import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const app = express();
const PORT = 3000;

// Set up large payload limits for handling uploaded pictures in base64 format
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Lazy-loaded Gemini Client
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is missing. Please configure it in your Settings > Secrets.");
    }
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return geminiClient;
}

// Helper to convert base64 payload to parts object for GenAI SDK
function makeImagePart(base64Str: string) {
  // Extract data and mime type from data:image/png;base64,...
  const match = base64Str.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return {
      inlineData: {
        mimeType: match[1],
        data: match[2],
      },
    };
  }
  return {
    inlineData: {
      mimeType: "image/png",
      data: base64Str,
    },
  };
}

// 1. OBJECT DETECTION ENDPOINT
// Uses Gemini to find subjects in the image and returns precise relative bounding boxes (0 to 1000 scale)
app.post("/api/gemini/detect", async (req, res) => {
  try {
    const { image } = req.body;
    if (!image) {
      return res.status(400).json({ error: "Missing image data" });
    }

    const ai = getGeminiClient();
    const imagePart = makeImagePart(image);

    const systemInstruction = 
      "You are an expert computer vision model. Your task is to detect all prominent individual foreground objects and subjects " +
      "(such as people, animals, vehicles, tables, cups, chairs, bags, trees, electronic items, etc.) " +
      "excluding the general ambient background. " +
      "For each object, specify its label/name, and a precise bounding box coordinate using a 0 to 1000 scale, " +
      "where ymin, xmin, ymax, xmax represent fractions of height and width multiplied by 1000 (0 is top/left, 1000 is bottom/right). " +
      "Identify the individual objects so the user can click to erase them. " +
      "Be highly accurate and return ONLY valid JSON matching the schema.";

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        imagePart,
        { text: "Identify all prominent individual objects and people with their pixel bounding boxes." }
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          description: "List of detected objects in the image",
          items: {
            type: Type.OBJECT,
            properties: {
              label: {
                type: Type.STRING,
                description: "Human-friendly short label referring to the object (e.g. 'Person', 'Dog', 'Red Backpack')"
              },
              ymin: {
                type: Type.INTEGER,
                description: "Top boundary from 0 (top of image) to 1000 (bottom of image)"
              },
              xmin: {
                type: Type.INTEGER,
                description: "Left boundary from 0 (left of image) to 1000 (right of image)"
              },
              ymax: {
                type: Type.INTEGER,
                description: "Bottom boundary from 0 to 1000"
              },
              xmax: {
                type: Type.INTEGER,
                description: "Right boundary from 0 to 1000"
              }
            },
            required: ["label", "ymin", "xmin", "ymax", "xmax"]
          }
        }
      }
    });

    const textResponse = response.text;
    if (!textResponse) {
      return res.json({ objects: [] });
    }

    const parsed = JSON.parse(textResponse.trim());
    res.json({ objects: Array.isArray(parsed) ? parsed : [] });
  } catch (error: any) {
    console.error("Error in /api/gemini/detect:", error);
    res.status(500).json({ error: error.message || "Failed to analyze objects on the server." });
  }
});

// 2. BACKGROUND REPLACEMENT ENDPOINT (MULTIMODAL EDIT)
// Uses gemini-2.5-flash-image (or fallback) to replace background
app.post("/api/gemini/replace-background", async (req, res) => {
  try {
    const { image, prompt } = req.body;
    if (!image || !prompt) {
      return res.status(400).json({ error: "Missing image or prompt data" });
    }

    const ai = getGeminiClient();
    const imagePart = makeImagePart(image);

    // Let's call the image generation and editing model
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: [
        imagePart,
        {
          text: `Replace the entire background scenery of this image with a new background defined as: "${prompt}". ` +
                `Keep the primary foreground subjects and objects (people, animals, main front items) completely unaltered. ` +
                `Blend the foreground seamlessly with the new ambient lighting, shadows, and mood of the new background.`
        }
      ]
    });

    // Check candidate parts for image
    let base64Result: string | null = null;
    const candidates = response.candidates;
    if (candidates && candidates[0]?.content?.parts) {
      for (const part of candidates[0].content.parts) {
        if (part.inlineData?.data) {
          base64Result = `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`;
          break;
        }
      }
    }

    if (base64Result) {
      return res.json({ imageUrl: base64Result });
    } else {
      // If no inlineData image was returned directly, check if we have text response description or fallback
      console.warn("Gemini did not return an inline edited image directly. Returning prompt fallback suggestion.");
      return res.status(422).json({ 
        error: "Direct image-to-image edit requires a Paid API Key or specific clearance in nano banana models. Let's use our clean overlay background generator instead!" 
      });
    }
  } catch (error: any) {
    console.error("Error in /api/gemini/replace-background:", error);
    res.status(500).json({ 
      error: error.message || "Failed to call Gemini image-edit API. Make sure a valid API key is set." 
    });
  }
});

// 3. SEPARATE BACKGROUND IMAGE GENERATION
// Generates a fully new background from scratch that we can perfectly stitch under the foreground
app.post("/api/gemini/generate-bg-image", async (req, res) => {
  try {
    const { prompt, aspectRatio = "4:3" } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    const ai = getGeminiClient();

    // Use gemini-2.5-flash-image to generate the scenery
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: {
        parts: [
          { text: `A beautiful clean high-resolution background scenery of: ${prompt}. No people or animals in the scene, empty landscape, high detail, photorealistic.` }
        ]
      },
      config: {
        imageConfig: {
          aspectRatio: aspectRatio as any
        }
      }
    });

    let base64Result: string | null = null;
    const candidates = response.candidates;
    if (candidates && candidates[0]?.content?.parts) {
      for (const part of candidates[0].content.parts) {
        if (part.inlineData?.data) {
          base64Result = `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`;
          break;
        }
      }
    }

    if (base64Result) {
      return res.json({ imageUrl: base64Result });
    } else {
      throw new Error("No image was returned from Gemini.");
    }
  } catch (error: any) {
    console.error("Error in /api/gemini/generate-bg-image:", error);
    res.status(500).json({ error: error.message || "Failed to generate new background scenery." });
  }
});

// START EXPRESS/VITE INTEGRATION
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Vite Dev Mode setup
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production build setup
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[All Remover] Server listening on http://localhost:${PORT}`);
  });
}

startServer();

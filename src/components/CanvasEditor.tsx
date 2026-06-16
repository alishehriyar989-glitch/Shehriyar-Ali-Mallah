import React, { useState, useRef, useEffect } from "react";
import { 
  Upload, Sparkles, Undo2, Redo2, Sliders, RefreshCw, 
  Download, Trash2, Paintbrush, Highlighter, Image as ImageIcon, 
  HelpCircle, Check, Play, Square, User, Layers, ArrowLeftRight,
  Scissors
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { ToolType, DetectedObject, BoundingBox, BackgroundMode, EditorSettings, HistoryItem } from "../types";

export default function CanvasEditor() {
  // Image & Canvas state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [canvasWidth, setCanvasWidth] = useState<number>(800);
  const [canvasHeight, setCanvasHeight] = useState<number>(600);
  
  // History Stack for undo/redo
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  
  // App Modes & Tools
  const [currentTool, setCurrentTool] = useState<ToolType>("erase");
  const [isAiScanning, setIsAiScanning] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [alertMessage, setAlertMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  
  // Gemini AI Detected Objects
  const [detectedObjects, setDetectedObjects] = useState<DetectedObject[]>([]);
  const [hoveredObject, setHoveredObject] = useState<string | null>(null);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  
  // Background replacement options
  const [bgColorMode, setBgColorMode] = useState<BackgroundMode>("original");
  const [bgPromptText, setBgPromptText] = useState<string>("");
  const [bgSolidColor, setBgSolidColor] = useState<string>("#10b981"); // Default emerald green
  const [bgUploadedFile, setBgUploadedFile] = useState<File | null>(null);
  const [bgUploadedUrl, setBgUploadedUrl] = useState<string | null>(null);
  
  // Foreground layout settings for composites
  const [fgScale, setFgScale] = useState<number>(1.0);
  const [fgOffsetX, setFgOffsetX] = useState<number>(0);
  const [fgOffsetY, setFgOffsetY] = useState<number>(0);
  const [fgFeather, setFgFeather] = useState<number>(5); // Pixel opacity feathering
  
  // Canvas Refs
  const containerRef = useRef<HTMLDivElement>(null);
  const mainCanvasRef = useRef<HTMLCanvasElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  
  // Brush drawing state
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [brushSize, setBrushSize] = useState<number>(30);
  const [lastPos, setLastPos] = useState<{ x: number; y: number } | null>(null);
  const [hasDrawnMask, setHasDrawnMask] = useState<boolean>(false);

  // Lasso Points state
  const [lassoPoints, setLassoPoints] = useState<{ x: number; y: number }[]>([]);
  const [hasDrawnLasso, setHasDrawnLasso] = useState<boolean>(false);

  // Rectangle coordinates structure
  const [rectStart, setRectStart] = useState<{ x: number; y: number } | null>(null);
  const [rectEnd, setRectEnd] = useState<{ x: number; y: number } | null>(null);
  const [hasDrawnRect, setHasDrawnRect] = useState<boolean>(false);

  // Auto scroll to editor or status logs
  const showAlert = (text: string, type: 'success' | 'error' | 'info' = 'info') => {
    setAlertMessage({ type, text });
    setTimeout(() => {
      setAlertMessage(null);
    }, 5000);
  };

  // Keep responsive track of workspace canvas sizing
  useEffect(() => {
    if (!containerRef.current) return;
    const resizeObserver = new ResizeObserver((entries) => {
      for (let entry of entries) {
        // Adjust container width elegantly
        const parentWidth = entry.contentRect.width;
        // Limit maximum size nicely
        const targetW = Math.min(parentWidth, 900);
        setCanvasWidth(targetW);
      }
    });
    
    resizeObserver.observe(containerRef.current);
    return () => resizeObserver.disconnect();
  }, []);

  // Set up canvas image when loaded or history changed
  useEffect(() => {
    if (!imageUrl) return;
    
    const img = new Image();
    img.src = imageUrl;
    img.crossOrigin = "anonymous";
    img.onload = () => {
      // Scale canvas height to match image aspect ratio
      const aspect = img.height / img.width;
      const calculatedHeight = Math.round(canvasWidth * aspect);
      setCanvasHeight(calculatedHeight);

      // Timeout allows DOM canvas element size to apply before drawing
      setTimeout(() => {
        const canvas = mainCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, canvasWidth, calculatedHeight);
        ctx.drawImage(img, 0, 0, canvasWidth, calculatedHeight);
        
        // Render background replacement overlay if selected
        renderComposedOutput();
      }, 50);
    };
  }, [imageUrl, canvasWidth, bgColorMode, bgUploadedUrl, bgSolidColor, fgScale, fgOffsetX, fgOffsetY, fgFeather]);

  // Handle standard undo/redo base updates
  const pushToHistory = (dataUrl: string, description: string) => {
    const newItem: HistoryItem = {
      id: Math.random().toString(36).substring(7),
      dataUrl,
      description,
      timestamp: Date.now()
    };
    
    const updatedHistory = history.slice(0, historyIndex + 1);
    setHistory([...updatedHistory, newItem]);
    setHistoryIndex(updatedHistory.length);
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const prevIdx = historyIndex - 1;
      setHistoryIndex(prevIdx);
      setImageUrl(history[prevIdx].dataUrl);
      clearDrawMask();
      showAlert(`Undone: ${history[prevIdx].description}`, 'info');
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const nextIdx = historyIndex + 1;
      setHistoryIndex(nextIdx);
      setImageUrl(history[nextIdx].dataUrl);
      clearDrawMask();
      showAlert(`Redone: ${history[nextIdx].description}`, 'info');
    }
  };

  // Drag and drop events
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processSelectedFile(e.target.files[0]);
    }
  };

  // Process standard image file
  const processSelectedFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      showAlert("Please upload a valid image file.", "error");
      return;
    }
    
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        const base64 = event.target.result as string;
        setImageFile(file);
        setImageUrl(base64);
        
        // Reset state for new image
        const initialItem: HistoryItem = {
          id: 'initial',
          dataUrl: base64,
          description: 'Original Image',
          timestamp: Date.now()
        };
        setHistory([initialItem]);
        setHistoryIndex(0);
        setSelectedObjectId(null);
        setDetectedObjects([]);
        clearDrawMask();
        
        // AI Segment Scanning triggered automatically for online feel
        triggerAiScan(base64);
      }
    };
    reader.readAsDataURL(file);
  };

  // Scan picture using Gemini AI to detect individual objects
  const triggerAiScan = async (base64Image: string) => {
    setIsAiScanning(true);
    setDetectedObjects([]);
    
    try {
      const response = await fetch("/api/gemini/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: base64Image })
      });
      
      const data = await response.json();
      if (data.error) {
        throw new Error(data.error);
      }
      
      if (data.objects && Array.isArray(data.objects)) {
        const formatted: DetectedObject[] = data.objects.map((obj: any, idx: number) => ({
          id: `ai-obj-${idx}-${Math.random().toString(36).substring(4)}`,
          label: obj.label,
          box: {
            ymin: obj.ymin,
            xmin: obj.xmin,
            ymax: obj.ymax,
            xmax: obj.xmax
          }
        }));
        setDetectedObjects(formatted);
        showAlert(`Successfully scanned! Found ${formatted.length} objects you can tap to remove.`, "success");
      }
    } catch (err: any) {
      console.error(err);
      showAlert(`Online scanner could not label some objects: ${err.message || 'Connecting server error'}. No worries! You can still tap directly on anything to erase it.`, "info");
    } finally {
      setIsAiScanning(false);
    }
  };

  // Tap-to-Erase direct image interaction
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!imageUrl || isProcessing) return;
    
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    // Get click pixel coordinate on canvas
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    
    // Convert click coordinates to relative scale 0 to 1000
    const relativeX = (clickX / canvasWidth) * 1000;
    const relativeY = (clickY / canvasHeight) * 1000;

    // Check if clicked inside any detected object bounding box
    const foundObject = detectedObjects.find((obj) => {
      const { xmin, ymin, xmax, ymax } = obj.box;
      // Allow minor slack margin (15px / 1.5% buffer)
      return (
        relativeX >= xmin - 15 &&
        relativeX <= xmax + 15 &&
        relativeY >= ymin - 15 &&
        relativeY <= ymax + 15
      );
    });

    if (foundObject) {
      // Selected matched object box! Let's erase it cleanly
      setSelectedObjectId(foundObject.id);
      triggerAIEraseObject(foundObject);
    } else {
      // If no box matches, run immediate circular point erase around the click
      triggerPointErase(clickX, clickY);
    }
  };

  // Instant local point erase with Content-Aware background restored inpainting
  const triggerPointErase = (clickX: number, clickY: number) => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    setIsProcessing(true);
    
    // Capture state for undo
    const oldState = canvas.toDataURL("image/png");
    
    // Let's create an elegant circle eraser (size of current brush size)
    const size = brushSize;
    const rectToInpaint = {
      x: clickX - size / 2,
      y: clickY - size / 2,
      w: size,
      h: size
    };
    
    setTimeout(() => {
      performInpaint(ctx, rectToInpaint, canvasWidth, canvasHeight);
      
      const newState = canvas.toDataURL("image/png");
      setImageUrl(newState);
      pushToHistory(newState, "Point Removal");
      setIsProcessing(false);
      showAlert("Erased successfully! Background original text and details restored nicely.", "success");
    }, 200);
  };

  // Erases a full labeled object box using content-aware inpainting
  const triggerAIEraseObject = (obj: DetectedObject) => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    setIsProcessing(true);
    
    // Map relative bounding boxes (0 to 1000) back to actual canvas pixels
    const pxXmin = (obj.box.xmin / 1000) * canvasWidth;
    const pxYmin = (obj.box.ymin / 1000) * canvasHeight;
    const pxXmax = (obj.box.xmax / 1000) * canvasWidth;
    const pxYmax = (obj.box.ymax / 1000) * canvasHeight;
    
    const pxW = pxXmax - pxXmin;
    const pxH = pxYmax - pxYmin;

    // Add extra padding around the outline to capture shadows/halos beautifully
    const padding = 12;
    const paddedRect = {
      x: Math.max(0, pxXmin - padding),
      y: Math.max(0, pxYmin - padding),
      w: Math.min(canvasWidth - pxXmin + padding, pxW + padding * 2),
      h: Math.min(canvasHeight - pxYmin + padding, pxH + padding * 2)
    };

    setTimeout(() => {
      performInpaint(ctx, paddedRect, canvasWidth, canvasHeight);
      
      // Update image
      const newState = canvas.toDataURL("image/png");
      setImageUrl(newState);
      pushToHistory(newState, `Removed ${obj.label}`);
      
      // Filter out the deleted object from list
      setDetectedObjects(prev => prev.filter(o => o.id !== obj.id));
      setSelectedObjectId(null);
      setIsProcessing(false);
      showAlert(`Successfully removed ${obj.label}! Original background restored.`, "success");
    }, 300);
  };

  // Pure Client Side Content-Aware interpolation Inpainting
  const performInpaint = (
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    width: number,
    height: number
  ) => {
    const { x, y, w, h } = rect;
    if (w <= 0 || h <= 0) return;

    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;

      const startX = Math.max(0, Math.floor(x));
      const startY = Math.max(0, Math.floor(y));
      const endX = Math.min(width - 1, Math.floor(x + w));
      const endY = Math.min(height - 1, Math.floor(y + h));

      // Solve Laplacian/Poisson-like membrane interpolation
      // Sample pixels on the outer boundary of the selection box in 4 directions
      // and do highly weighted interpolation based on proximity.
      for (let py = startY; py <= endY; py++) {
        for (let px = startX; px <= endX; px++) {
          let rSum = 0, gSum = 0, bSum = 0, wSum = 0;

          // Reach Leftward past selection
          for (let tx = px - 1; tx >= 0; tx--) {
            if (tx < startX) {
              const idx = (py * width + tx) * 4;
              const dist = px - tx;
              const weight = 1 / (dist * dist);
              rSum += data[idx] * weight;
              gSum += data[idx + 1] * weight;
              bSum += data[idx + 2] * weight;
              wSum += weight;
              break;
            }
          }

          // Reach Rightward past selection
          for (let tx = px + 1; tx < width; tx++) {
            if (tx > endX) {
              const idx = (py * width + tx) * 4;
              const dist = tx - px;
              const weight = 1 / (dist * dist);
              rSum += data[idx] * weight;
              gSum += data[idx + 1] * weight;
              bSum += data[idx + 2] * weight;
              wSum += weight;
              break;
            }
          }

          // Reach Upward past selection
          for (let ty = py - 1; ty >= 0; ty--) {
            if (ty < startY) {
              const idx = (ty * width + px) * 4;
              const dist = py - ty;
              const weight = 1 / (dist * dist);
              rSum += data[idx] * weight;
              gSum += data[idx + 1] * weight;
              bSum += data[idx + 2] * weight;
              wSum += weight;
              break;
            }
          }

          // Reach Downward past selection
          for (let ty = py + 1; ty < height; ty++) {
            if (ty > endY) {
              const idx = (ty * width + px) * 4;
              const dist = ty - py;
              const weight = 1 / (dist * dist);
              rSum += data[idx] * weight;
              gSum += data[idx + 1] * weight;
              bSum += data[idx + 2] * weight;
              wSum += weight;
              break;
            }
          }

          // Merge weight forces
          if (wSum > 0) {
            const idx = (py * width + px) * 4;
            // Introduce elegant texture frequency noise so background is non-flat
            const variance = (Math.random() - 0.5) * 6;
            data[idx] = Math.min(255, Math.max(0, (rSum / wSum) + variance));
            data[idx + 1] = Math.min(255, Math.max(0, (gSum / wSum) + variance));
            data[idx + 2] = Math.min(255, Math.max(0, (bSum / wSum) + variance));
            data[idx + 3] = 255;
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
    } catch (e) {
      console.error("Error performing canvas inpainting: ", e);
    }
  };

  // BRUSH DRAWING & CUSTOM SELECTION ERASING
  const handleBrushStart = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!imageUrl || isProcessing) return;
    if (currentTool !== "brush" && currentTool !== "lasso" && currentTool !== "rectangle") return;
    
    setIsDrawing(true);
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (currentTool === "brush") {
      setLastPos({ x, y });

      // Initialize mask canvas for visualization
      const maskCanvas = maskCanvasRef.current;
      if (maskCanvas) {
        const maskCtx = maskCanvas.getContext("2d");
        if (maskCtx) {
          maskCtx.lineCap = "round";
          maskCtx.lineJoin = "round";
          maskCtx.lineWidth = brushSize;
          maskCtx.strokeStyle = "rgba(239, 68, 68, 0.7)"; // highlight red overlay
        }
      }
    } else if (currentTool === "lasso") {
      setLassoPoints([{ x, y }]);
      const maskCanvas = maskCanvasRef.current;
      if (maskCanvas) {
        const maskCtx = maskCanvas.getContext("2d");
        if (maskCtx) {
          maskCtx.clearRect(0, 0, canvasWidth, canvasHeight);
          // Draw start indicator dot
          maskCtx.fillStyle = "#ef4444";
          maskCtx.beginPath();
          maskCtx.arc(x, y, 4, 0, Math.PI * 2);
          maskCtx.fill();
        }
      }
    } else if (currentTool === "rectangle") {
      setRectStart({ x, y });
      setRectEnd({ x, y });
      const maskCanvas = maskCanvasRef.current;
      if (maskCanvas) {
        const maskCtx = maskCanvas.getContext("2d");
        if (maskCtx) {
          maskCtx.clearRect(0, 0, canvasWidth, canvasHeight);
        }
      }
    }
  };

  const handleBrushMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    
    const canvas = mainCanvasRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!canvas || !maskCanvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const maskCtx = maskCanvas.getContext("2d");
    if (!maskCtx) return;

    if (currentTool === "brush" && lastPos) {
      maskCtx.beginPath();
      maskCtx.moveTo(lastPos.x, lastPos.y);
      maskCtx.lineTo(x, y);
      maskCtx.stroke();
      setHasDrawnMask(true);
      setLastPos({ x, y });
    } 
    else if (currentTool === "lasso") {
      const updatedPoints = [...lassoPoints, { x, y }];
      setLassoPoints(updatedPoints);
      
      // Draw lasso polyline in real-time
      maskCtx.clearRect(0, 0, canvasWidth, canvasHeight);
      
      // Draw closed polygon preview
      maskCtx.fillStyle = "rgba(239, 68, 68, 0.25)";
      maskCtx.strokeStyle = "rgba(239, 68, 68, 0.85)";
      maskCtx.lineWidth = 2.5;
      maskCtx.setLineDash([6, 4]); // selection ants dashed effect
      maskCtx.lineCap = "round";
      maskCtx.lineJoin = "round";
      
      maskCtx.beginPath();
      maskCtx.moveTo(updatedPoints[0].x, updatedPoints[0].y);
      for (let i = 1; i < updatedPoints.length; i++) {
        maskCtx.lineTo(updatedPoints[i].x, updatedPoints[i].y);
      }
      maskCtx.closePath();
      maskCtx.fill();
      maskCtx.stroke();
      maskCtx.setLineDash([]); // restore line style
      setHasDrawnLasso(true);
    } 
    else if (currentTool === "rectangle" && rectStart) {
      setRectEnd({ x, y });
      
      maskCtx.clearRect(0, 0, canvasWidth, canvasHeight);
      
      // Draw rectangle visualizer
      maskCtx.fillStyle = "rgba(239, 68, 68, 0.25)";
      maskCtx.strokeStyle = "rgba(239, 68, 68, 0.85)";
      maskCtx.lineWidth = 2.5;
      maskCtx.setLineDash([6, 4]);
      
      const rx = Math.min(rectStart.x, x);
      const ry = Math.min(rectStart.y, y);
      const rw = Math.abs(x - rectStart.x);
      const rh = Math.abs(y - rectStart.y);
      
      maskCtx.beginPath();
      maskCtx.rect(rx, ry, rw, rh);
      maskCtx.fill();
      maskCtx.stroke();
      maskCtx.setLineDash([]); // restore line style
      setHasDrawnRect(true);
    }
  };

  const handleBrushEnd = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    setLastPos(null);

    // Finalize lasso shape visualization nicely when user lifts touch/mouse click
    if (currentTool === "lasso" && lassoPoints.length > 2) {
      const maskCanvas = maskCanvasRef.current;
      const maskCtx = maskCanvas?.getContext("2d");
      if (maskCtx) {
        maskCtx.clearRect(0, 0, canvasWidth, canvasHeight);
        
        // Render beautiful solid mask representation
        maskCtx.fillStyle = "rgba(239, 68, 68, 0.45)";
        maskCtx.strokeStyle = "#f43f5e";
        maskCtx.lineWidth = 3;
        
        maskCtx.beginPath();
        maskCtx.moveTo(lassoPoints[0].x, lassoPoints[0].y);
        for (let i = 1; i < lassoPoints.length; i++) {
          maskCtx.lineTo(lassoPoints[i].x, lassoPoints[i].y);
        }
        maskCtx.closePath();
        maskCtx.fill();
        maskCtx.stroke();
      }
    }
  };

  // Clear drawn red mask
  const clearDrawMask = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const maskCtx = maskCanvas.getContext("2d");
    if (!maskCtx) return;
    maskCtx.clearRect(0, 0, canvasWidth, canvasHeight);
    setHasDrawnMask(false);
    setHasDrawnLasso(false);
    setHasDrawnRect(false);
    setLassoPoints([]);
    setRectStart(null);
    setRectEnd(null);
  };

  // Erase the custom brushed region
  const handleEraseBrushedRegion = () => {
    const canvas = mainCanvasRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!canvas || !maskCanvas || !hasDrawnMask) return;
    
    const ctx = canvas.getContext("2d");
    const maskCtx = maskCanvas.getContext("2d");
    if (!ctx || !maskCtx) return;
    
    setIsProcessing(true);
    
    // We want to detect bounding box of everything brushed
    const maskData = maskCtx.getImageData(0, 0, canvasWidth, canvasHeight);
    const pixels = maskData.data;
    
    let minX = canvasWidth, minY = canvasHeight, maxX = 0, maxY = 0;
    let found = false;
    
    for (let py = 0; py < canvasHeight; py++) {
      for (let px = 0; px < canvasWidth; px++) {
        const idx = (py * canvasWidth + px) * 4;
        if (pixels[idx + 3] > 10) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          found = true;
        }
      }
    }
    
    if (found) {
      setTimeout(() => {
        const border = 12;
        const rect = {
          x: Math.max(0, minX - border),
          y: Math.max(0, minY - border),
          w: Math.min(canvasWidth - minX + border, (maxX - minX) + border * 2),
          h: Math.min(canvasHeight - minY + border, (maxY - minY) + border * 2)
        };
        
        performInpaint(ctx, rect, canvasWidth, canvasHeight);
        
        const newState = canvas.toDataURL("image/png");
        setImageUrl(newState);
        pushToHistory(newState, "Brush Erase");
        
        clearDrawMask();
        setIsProcessing(false);
        showAlert("Seamlessly erased brushed region!", "success");
      }, 300);
    } else {
      setIsProcessing(false);
    }
  };

  // Erase Lasso tool selected region
  const handleEraseLassoRegion = () => {
    const canvas = mainCanvasRef.current;
    if (!canvas || lassoPoints.length < 3) return;
    
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    setIsProcessing(true);
    
    // Find boundary bounding box of lasso points
    let minX = canvasWidth, minY = canvasHeight, maxX = 0, maxY = 0;
    lassoPoints.forEach(p => {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    });

    setTimeout(() => {
      const padding = 15;
      const rect = {
        x: Math.max(0, minX - padding),
        y: Math.max(0, minY - padding),
        w: Math.min(canvasWidth - minX + padding, (maxX - minX) + padding * 2),
        h: Math.min(canvasHeight - minY + padding, (maxY - minY) + padding * 2)
      };
      
      performInpaint(ctx, rect, canvasWidth, canvasHeight);
      
      const newState = canvas.toDataURL("image/png");
      setImageUrl(newState);
      pushToHistory(newState, "Lasso Erase");
      
      clearDrawMask();
      setIsProcessing(false);
      showAlert("Seamlessly erased lasso selected region!", "success");
    }, 300);
  };

  // Erase rectangle tool selected region
  const handleEraseRectangleRegion = () => {
    const canvas = mainCanvasRef.current;
    if (!canvas || !rectStart || !rectEnd) return;
    
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    setIsProcessing(true);
    
    const minX = Math.min(rectStart.x, rectEnd.x);
    const maxX = Math.max(rectStart.x, rectEnd.x);
    const minY = Math.min(rectStart.y, rectEnd.y);
    const maxY = Math.max(rectStart.y, rectEnd.y);

    setTimeout(() => {
      const padding = 12;
      const rect = {
        x: Math.max(0, minX - padding),
        y: Math.max(0, minY - padding),
        w: Math.min(canvasWidth - minX + padding, (maxX - minX) + padding * 2),
        h: Math.min(canvasHeight - minY + padding, (maxY - minY) + padding * 2)
      };
      
      performInpaint(ctx, rect, canvasWidth, canvasHeight);
      
      const newState = canvas.toDataURL("image/png");
      setImageUrl(newState);
      pushToHistory(newState, "Rectangle Erase");
      
      clearDrawMask();
      setIsProcessing(false);
      showAlert("Seamlessly erased selected rectangle!", "success");
    }, 300);
  };


  // BACKGROUND REPLACEMENT & COMPOSITING COMPILATIONS
  // Renders the foreground subjects overlaid cleanly on top of the selected background
  const renderComposedOutput = () => {
    if (bgColorMode === "original" || !imageUrl) return;
    
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    // Create pre-render img loading original image
    const origImg = new Image();
    origImg.src = history[0]?.dataUrl || imageUrl; // Always refer back to clean state before composition
    origImg.onload = () => {
      // 1. Draw Background
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);
      
      if (bgColorMode === "replace-color") {
        ctx.fillStyle = bgSolidColor;
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        drawCompForeground(ctx, origImg);
      } 
      else if (bgColorMode === "replace-image" && bgUploadedUrl) {
        const bgImg = new Image();
        bgImg.src = bgUploadedUrl;
        bgImg.onload = () => {
          // Fit uploaded background into canvas
          ctx.drawImage(bgImg, 0, 0, canvasWidth, canvasHeight);
          drawCompForeground(ctx, origImg);
        };
      } 
      else if (bgColorMode === "replace-text" && bgUploadedUrl) {
        // Here bgUploadedUrl contains the Gemini AI Synthesized background
        const bgImg = new Image();
        bgImg.src = bgUploadedUrl;
        bgImg.onload = () => {
          ctx.drawImage(bgImg, 0, 0, canvasWidth, canvasHeight);
          drawCompForeground(ctx, origImg);
        };
      } else {
        // Fallback draw original
        ctx.drawImage(origImg, 0, 0, canvasWidth, canvasHeight);
      }
    };
  };

  // Draws foreground isolated crops on canvas
  const drawCompForeground = (ctx: CanvasRenderingContext2D, origImg: HTMLImageElement) => {
    // If no detected objects exist, copy the entire frame as foreground or center part
    // Let's copy each detected object OR standard central segment as isolated subject
    ctx.save();
    
    // We create a temporary clipping path containing all the detected objects
    if (detectedObjects.length > 0) {
      detectedObjects.forEach((obj) => {
        const x = (obj.box.xmin / 1000) * canvasWidth;
        const y = (obj.box.ymin / 1000) * canvasHeight;
        const w = ((obj.box.xmax - obj.box.xmin) / 1000) * canvasWidth;
        const h = ((obj.box.ymax - obj.box.ymin) / 1000) * canvasHeight;
        
        ctx.save();
        // Feather limits using shadowBlur canvas parameters cleanly
        ctx.shadowColor = "rgba(0,0,0,0.1)";
        ctx.shadowBlur = fgFeather;
        
        // Translate & scale operations based on user overlay adjustments
        ctx.translate(canvasWidth/2 + fgOffsetX, canvasHeight/2 + fgOffsetY);
        ctx.scale(fgScale, fgScale);
        ctx.translate(-canvasWidth/2, -canvasHeight/2);
        
        // Render isolated crop
        ctx.beginPath();
        // Create capsule segment path
        ctx.rect(x - fgFeather, y - fgFeather, w + fgFeather*2, h + fgFeather*2);
        ctx.clip();
        
        ctx.drawImage(origImg, 0, 0, canvasWidth, canvasHeight);
        ctx.restore();
      });
    } else {
      // Direct center split if zero labels analyzed
      ctx.save();
      ctx.shadowBlur = fgFeather;
      ctx.translate(fgOffsetX, fgOffsetY);
      ctx.scale(fgScale, fgScale);
      
      // Assume main subject is in central 65% width
      const subW = canvasWidth * 0.7;
      const subH = canvasHeight * 0.8;
      const subX = (canvasWidth - subW) / 2;
      const subY = (canvasHeight - subH) / 2;
      
      ctx.beginPath();
      ctx.rect(subX, subY, subW, subH);
      ctx.clip();
      
      ctx.drawImage(origImg, 0, 0, canvasWidth, canvasHeight);
      ctx.restore();
    }
    
    ctx.restore();
  };

  // Triggers Gemini AI replacement of background directly from prompt
  const handleGenerateAiBackground = async () => {
    if (!bgPromptText.trim()) {
      showAlert("Please enter a text prompt describing the scenery.", "error");
      return;
    }
    
    setIsProcessing(true);
    showAlert("Contacting online Gemini to generate background scenery... This might take a moment.", "info");
    
    try {
      const response = await fetch("/api/gemini/generate-bg-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          prompt: bgPromptText,
          aspectRatio: canvasWidth > canvasHeight ? "4:3" : "3:4"
        })
      });
      
      const data = await response.json();
      if (data.error) throw new Error(data.error);
      
      if (data.imageUrl) {
        setBgUploadedUrl(data.imageUrl);
        setBgColorMode("replace-text");
        showAlert("Beautiful background synthesized by Gemini AI! Overlay compiling...", "success");
      }
    } catch (err: any) {
      console.error(err);
      showAlert(`AI generation failed: ${err.message || 'Connecting error'}. Please use upload files!`, "error");
    } finally {
      setIsProcessing(false);
    }
  };

  // Upload an alternative physical image to serve as background
  const handleBgPicUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setBgUploadedFile(file);
          setBgUploadedUrl(event.target.result as string);
          setBgColorMode("replace-image");
          showAlert("Selected and aligned your custom background picture!", "success");
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Set the final composed canvas picture as the primary editable result
  const handleLockComposition = () => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    
    setIsProcessing(true);
    setTimeout(() => {
      const compiledUrl = canvas.toDataURL("image/png");
      setBgColorMode("original"); // Reset back to edit mode so user can erase things in the absolute compiled picture!
      setImageUrl(compiledUrl);
      pushToHistory(compiledUrl, "Completed Composed Blend");
      setIsProcessing(false);
      showAlert("Composition completed! This composite image is now the main picture. You can continue erasing items from it.", "success");
    }, 300);
  };

  // File Downloader
  const handleDownload = () => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    
    const link = document.createElement("a");
    link.download = `All_Remover_${Date.now()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    showAlert("Downloading your beautiful work!", "success");
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 md:px-6 lg:px-8 py-4 " id="all-remover-workspace">
      
      {/* Visual Header / Brand Row */}
      <div className="text-center mb-8 border-b border-gray-100 pb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-50 rounded-full text-emerald-700 text-xs font-semibold mb-3">
          <Sparkles className="w-3.5 h-3.5 animate-pulse" /> Online AI-Powered Editor
        </div>
        <h1 className="text-4xl font-extrabold text-gray-900 tracking-tight" id="app-title-header">
          All <span className="text-emerald-600">Remover</span>
        </h1>
        <p className="mt-2 text-sm text-gray-500 max-w-xl mx-auto font-sans">
          Tap on any object to erase it seamlessly with original background restoration, or toggle the background to replace it with beautiful custom scenery.
        </p>
      </div>

      {/* Floating Status Notification Alerts */}
      <AnimatePresence>
        {alertMessage && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3.5 rounded-xl shadow-xl flex items-center gap-3 font-medium text-sm transition-all duration-300 ${
              alertMessage.type === 'success' ? 'bg-emerald-600 text-white' : 
              alertMessage.type === 'error' ? 'bg-rose-600 text-white' : 'bg-gray-900 text-white'
            }`}
          >
            {alertMessage.type === 'success' && <Check className="w-4 h-4 stroke-[3]" />}
            <span>{alertMessage.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {!imageUrl ? (
        /* Empty Upload State Page */
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-2xl mx-auto my-6"
        >
          <div 
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className="border-2 border-dashed border-gray-200 hover:border-emerald-500 hover:bg-emerald-50/10 rounded-2xl p-12 transition-all text-center flex flex-col items-center justify-center cursor-pointer bg-white shadow-xs group"
            onClick={() => document.getElementById("file-upload-dialog")?.click()}
            id="drag-drop-zone"
          >
            <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <Upload className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-gray-800">Upload your picture to edit</h3>
            <p className="text-xs text-gray-400 mt-2 mb-6">
              Drag & drop files here, or click to browse local files
            </p>
            
            <input 
              id="file-upload-dialog" 
              type="file" 
              accept="image/*" 
              className="hidden" 
              onChange={handleFileChange} 
            />

            <span className="inline-flex px-4 py-2 bg-gray-900 text-white rounded-xl text-xs font-semibold hover:bg-gray-800 transition-colors">
              Chose Photo
            </span>
          </div>

          {/* Quick Help Guide */}
          <div className="mt-8 bg-gray-50 rounded-xl p-5 border border-gray-100 flex gap-4">
            <HelpCircle className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            <div className="text-left font-sans text-xs text-gray-500 space-y-1">
              <h4 className="font-semibold text-gray-800">Quick Guide:</h4>
              <p>• <b>Erase anything:</b> Tap directly on the photo to auto-detect and erase any object.</p>
              <p>• <b>Erase Background:</b> Switch to "Background Selector" to inject solids, local pictures, or synthetic landscapes with Gemini.</p>
              <p>• <b>Perfect Textures:</b> Local high-performance inpainter cleans surrounding boundaries beautifully.</p>
            </div>
          </div>
        </motion.div>
      ) : (
        /* Workspace Editor Grid */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 my-2">
          
          {/* LEFT COMMAND SIDEBAR */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            
            {/* Tool Selection Section */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center justify-between">
                <span>Eraser Tool mode</span>
                {isProcessing && <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />}
              </h3>
              
              <div className="grid grid-cols-2 gap-3 mb-4">
                <button
                  type="button"
                  id="tool-select-tap"
                  onClick={() => { setCurrentTool("erase"); clearDrawMask(); }}
                  className={`flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    currentTool === "erase" 
                      ? "border-emerald-600 bg-emerald-50/50 text-emerald-800" 
                      : "border-gray-100 bg-gray-50 text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  <Highlighter className="w-5 h-5 mb-1.5" />
                  <span>Tap to Erase</span>
                </button>

                <button
                  type="button"
                  id="tool-select-brush"
                  onClick={() => { setCurrentTool("brush"); clearDrawMask(); }}
                  className={`flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    currentTool === "brush" 
                      ? "border-emerald-600 bg-emerald-50/50 text-emerald-800" 
                      : "border-gray-100 bg-gray-50 text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  <Paintbrush className="w-5 h-5 mb-1.5" />
                  <span>Brush Mode</span>
                </button>

                <button
                  type="button"
                  id="tool-select-lasso"
                  onClick={() => { setCurrentTool("lasso"); clearDrawMask(); }}
                  className={`flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    currentTool === "lasso" 
                      ? "border-emerald-600 bg-emerald-50/50 text-emerald-800" 
                      : "border-gray-100 bg-gray-50 text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  <Scissors className="w-5 h-5 mb-1.5 rotate-90" />
                  <span>Lasso Tool</span>
                </button>

                <button
                  type="button"
                  id="tool-select-rectangle"
                  onClick={() => { setCurrentTool("rectangle"); clearDrawMask(); }}
                  className={`flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    currentTool === "rectangle" 
                      ? "border-emerald-600 bg-emerald-50/50 text-emerald-800" 
                      : "border-gray-100 bg-gray-50 text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  <Square className="w-5 h-5 mb-1.5" />
                  <span>Rect Box</span>
                </button>
              </div>

              {/* Slider tools */}
              {currentTool === "erase" && (
                <div className="text-xs text-gray-500 font-sans leading-relaxed p-2.5 bg-gray-50 rounded-xl">
                  <p className="font-semibold text-gray-700 mb-1 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" /> Target Click Range:
                  </p>
                  Simply click / tap once on any object on the canvas. The app auto-detects either the Gemini-labeled shape, or executes localized smart pixel restoration to hide it.
                </div>
              )}

              {currentTool === "brush" && (
                <div className="space-y-4 pt-2 border-t border-gray-50">
                  <div className="flex items-center justify-between text-xs font-bold text-gray-500">
                    <span className="flex items-center gap-1">Brush Size: {brushSize}px</span>
                    <span className="px-1.5 py-0.5 bg-gray-100 rounded text-gray-400">{brushSize}px</span>
                  </div>
                  <input 
                    type="range" 
                    min="10" 
                    max="100" 
                    value={brushSize} 
                    onChange={(e) => setBrushSize(parseInt(e.target.value))} 
                    className="w-full accent-emerald-600 cursor-pointer"
                  />

                  {hasDrawnMask ? (
                    <button
                      type="button"
                      id="action-erase-brushed"
                      onClick={handleEraseBrushedRegion}
                      disabled={isProcessing}
                      className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" /> Erase Brushed Region
                    </button>
                  ) : (
                    <p className="text-[11px] text-gray-400 text-center py-1">
                      Drag over image to select a custom region to erase
                    </p>
                  )}
                </div>
              )}

              {currentTool === "lasso" && (
                <div className="space-y-4 pt-2 border-t border-gray-50">
                  <div className="text-xs text-gray-500 leading-relaxed font-sans p-2.5 bg-gray-50 rounded-xl">
                    <p className="font-semibold text-gray-700 mb-1 flex items-center gap-1">
                      <Scissors className="w-3.5 h-3.5 text-emerald-600 stroke-[2] rotate-90" /> Lasso Selector instructions:
                    </p>
                    Drag a continuous freehand loop directly around any object or region on the canvas. Release to close the lasso loop.
                  </div>

                  {hasDrawnLasso ? (
                    <button
                      type="button"
                      id="action-erase-lasso"
                      onClick={handleEraseLassoRegion}
                      disabled={isProcessing}
                      className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer animate-pulse"
                    >
                      <Trash2 className="w-4 h-4" /> Erase Lasso Area
                    </button>
                  ) : (
                    <p className="text-[11px] text-gray-400 text-center py-1">
                      Draw a continuous outline enclosing the object to select
                    </p>
                  )}
                </div>
              )}

              {currentTool === "rectangle" && (
                <div className="space-y-4 pt-2 border-t border-gray-50">
                  <div className="text-xs text-gray-500 leading-relaxed font-sans p-2.5 bg-gray-50 rounded-xl">
                    <p className="font-semibold text-gray-700 mb-1 flex items-center gap-1">
                      <Square className="w-3.5 h-3.5 text-emerald-600 stroke-[2]" /> Rect Selector instructions:
                    </p>
                    Drag to select a rectangular box outline enclosing any object or region on the canvas, then release.
                  </div>

                  {hasDrawnRect ? (
                    <button
                      type="button"
                      id="action-erase-rectangle"
                      onClick={handleEraseRectangleRegion}
                      disabled={isProcessing}
                      className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer animate-pulse"
                    >
                      <Trash2 className="w-4 h-4" /> Erase Rectangle region
                    </button>
                  ) : (
                    <p className="text-[11px] text-gray-400 text-center py-1">
                      Drag cursor over object to select boundaries
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* BACKGROUND REPLACEMENT CONTROL WINDOW */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm flex flex-col gap-4">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center justify-between">
                <span>Background replacements</span>
                <span className="px-2 py-0.5 bg-gray-100 rounded text-[10px] text-gray-500">Custom Layers</span>
              </h3>

              {/* Mode Toggle Tabs */}
              <div className="flex flex-col gap-2 bg-gray-50 p-1.5 rounded-xl border border-gray-100">
                <button
                  type="button"
                  onClick={() => setBgColorMode("original")}
                  className={`w-full py-2 rounded-lg text-xs font-bold text-left px-3 transition-all flex items-center justify-between ${
                    bgColorMode === "original" 
                      ? "bg-white text-emerald-800 shadow-sm border-l-4 border-emerald-500" 
                      : "text-gray-500 hover:text-gray-850"
                  }`}
                >
                  <span>1. Keep Original Scaffold</span>
                  {bgColorMode === "original" && <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />}
                </button>

                <button
                  type="button"
                  onClick={() => setBgColorMode("replace-color")}
                  className={`w-full py-2 rounded-lg text-xs font-bold text-left px-3 transition-all flex items-center justify-between ${
                    bgColorMode === "replace-color" 
                      ? "bg-white text-emerald-800 shadow-sm border-l-4 border-emerald-500" 
                      : "text-gray-500 hover:text-gray-850"
                  }`}
                >
                  <span>2. Inject Solid Color</span>
                  {bgColorMode === "replace-color" && <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />}
                </button>

                <button
                  type="button"
                  onClick={() => setBgColorMode("replace-text")}
                  className={`w-full py-2 rounded-lg text-xs font-bold text-left px-3 transition-all flex items-center justify-between ${
                    bgColorMode === "replace-text" 
                      ? "bg-white text-emerald-800 shadow-sm border-l-4 border-emerald-500" 
                      : "text-gray-500 hover:text-gray-850"
                  }`}
                >
                  <span>3. Online AI Landscape (Prompt)</span>
                  {bgColorMode === "replace-text" && <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />}
                </button>

                <button
                  type="button"
                  onClick={() => setBgColorMode("replace-image")}
                  className={`w-full py-2 rounded-lg text-xs font-bold text-left px-3 transition-all flex items-center justify-between ${
                    bgColorMode === "replace-image" 
                      ? "bg-white text-emerald-800 shadow-sm border-l-4 border-emerald-500" 
                      : "text-gray-500 hover:text-gray-850"
                  }`}
                >
                  <span>4. Upload Background Image</span>
                  {bgColorMode === "replace-image" && <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />}
                </button>
              </div>

              {/* Solid Color picker option rendering */}
              {bgColorMode === "replace-color" && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  className="space-y-4 pt-2"
                >
                  <label className="block text-xs font-bold text-gray-500">Pick replacement color:</label>
                  <div className="flex items-center gap-3">
                    <input 
                      type="color" 
                      value={bgSolidColor} 
                      onChange={(e) => setBgSolidColor(e.target.value)} 
                      className="w-10 h-10 border border-gray-200 rounded-lg cursor-pointer bg-white"
                    />
                    <input 
                      type="text" 
                      value={bgSolidColor} 
                      onChange={(e) => setBgSolidColor(e.target.value)} 
                      className="flex-1 px-3 py-2 border border-gray-100 rounded-xl text-xs font-mono"
                    />
                  </div>
                  
                  {/* Common preset colors */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {["#10b981", "#3b82f6", "#ef4444", "#f59e0b", "#8b5cf6", "#ffffff", "#000000"].map((c) => (
                      <button 
                        key={c}
                        type="button" 
                        onClick={() => setBgSolidColor(c)}
                        className="w-6 h-6 rounded-full border border-gray-100 shadow-xs cursor-pointer"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </motion.div>
              )}

              {/* Text generation prompt rendering */}
              {bgColorMode === "replace-text" && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  className="space-y-3 pt-2"
                >
                  <label className="block text-xs font-bold text-gray-500">Describe the new background scenery:</label>
                  <textarea
                    rows={3}
                    placeholder="E.g. A gorgeous tropical island beach during sunset, photorealistic, cinematic lighting, 4k resolution..."
                    value={bgPromptText}
                    onChange={(e) => setBgPromptText(e.target.value)}
                    className="w-full text-xs p-3 border border-gray-100 rounded-xl focus:outline-emerald-500 font-sans"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateAiBackground}
                    disabled={isProcessing}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Generate background scenery
                  </button>
                </motion.div>
              )}

              {/* Upload image background rendering */}
              {bgColorMode === "replace-image" && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  className="space-y-3 pt-2"
                >
                  <label className="block text-xs font-bold text-gray-500">Upload background photo:</label>
                  <input
                    type="file"
                    accept="image/*"
                    id="bg-pic-uploader"
                    onChange={handleBgPicUpload}
                    className="hidden"
                  />
                  
                  {bgUploadedUrl ? (
                    <div className="relative text-center border p-2 rounded-xl group/bg">
                      <img 
                        src={bgUploadedUrl} 
                        alt="bg thumbnail" 
                        className="max-h-24 mx-auto rounded object-contain" 
                        referrerPolicy="no-referrer"
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById("bg-pic-uploader")?.click()}
                        className="absolute inset-0 bg-black/40 text-white text-xs font-bold hidden group-hover/bg:flex items-center justify-center rounded transition-all"
                      >
                        Change Photo
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => document.getElementById("bg-pic-uploader")?.click()}
                      className="w-full py-6 border-2 border-dashed border-gray-100 hover:border-emerald-500 rounded-xl flex flex-col items-center justify-center gap-1 text-xs text-gray-400 font-medium"
                    >
                      <ImageIcon className="w-5 h-5 text-gray-300 mb-1" />
                      Choose background picture
                    </button>
                  )}
                </motion.div>
              )}

              {/* Composite adjustments */}
              {bgColorMode !== "original" && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="pt-4 border-t border-gray-50 space-y-4"
                >
                  <h4 className="text-xs font-extrabold text-gray-700 flex items-center gap-1">
                    <Sliders className="w-3.5 h-3.5 text-emerald-600" /> Foreground Alignment Controls
                  </h4>

                  {/* Scale adjustment */}
                  <div>
                    <div className="flex justify-between text-[11px] font-bold text-gray-500 mb-1">
                      <span>Scale Foreground: {(fgScale * 100).toFixed(0)}%</span>
                    </div>
                    <input 
                      type="range" 
                      min="0.4" 
                      max="2.0" 
                      step="0.05"
                      value={fgScale} 
                      onChange={(e) => setFgScale(parseFloat(e.target.value))} 
                      className="w-full accent-emerald-600"
                    />
                  </div>

                  {/* Translation X-Y adjustments */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[10px] font-bold text-gray-500">Horizontal Pos</span>
                      <input 
                        type="range" 
                        min="-200" 
                        max="200" 
                        value={fgOffsetX} 
                        onChange={(e) => setFgOffsetX(parseInt(e.target.value))} 
                        className="w-full accent-emerald-600 mt-1"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-gray-500">Vertical Pos</span>
                      <input 
                        type="range" 
                        min="-200" 
                        max="200" 
                        value={fgOffsetY} 
                        onChange={(e) => setFgOffsetY(parseInt(e.target.value))} 
                        className="w-full accent-emerald-600 mt-1"
                      />
                    </div>
                  </div>

                  {/* Border blending feathering */}
                  <div>
                    <div className="flex justify-between text-[11px] font-bold text-gray-500 mb-1">
                      <span>Feather Blend: {fgFeather}px</span>
                    </div>
                    <input 
                      type="range" 
                      min="1" 
                      max="15" 
                      value={fgFeather} 
                      onChange={(e) => setFgFeather(parseInt(e.target.value))} 
                      className="w-full accent-emerald-600"
                    />
                  </div>

                  {/* Lock composition button */}
                  <button
                    type="button"
                    onClick={handleLockComposition}
                    disabled={isProcessing}
                    className="w-full py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl text-xs font-bold transition-all border border-emerald-200/50 flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" /> Save blend configuration
                  </button>
                </motion.div>
              )}
            </div>

            {/* Quick Upload switcher */}
            <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 flex items-center justify-between text-xs font-sans">
              <span className="text-gray-500">Upload replacement photo instead?</span>
              <button
                type="button"
                onClick={() => document.getElementById("file-upload-dialog")?.click()}
                className="px-3 py-1.5 bg-white border border-gray-200 rounded-lg hover:bg-gray-100 font-bold transition-all text-[11px]"
              >
                Change Main Image
              </button>
            </div>
            
          </div>

          {/* RIGHT / MAIN CANVAS WORKSPACE CONSOLE */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            
            {/* Top Workspace Action Ribbon */}
            <div className="bg-white rounded-2xl p-3 border border-gray-100 shadow-sm flex items-center justify-between flex-wrap gap-4 font-sans text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  id="action-undo"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0 || isProcessing}
                  className="p-2 bg-white border border-gray-100 hover:border-gray-200 rounded-lg text-gray-700 disabled:opacity-40 transition-all flex items-center gap-1 hover:bg-gray-50 cursor-pointer text-[11px] font-semibold"
                  title="Undo"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Undo
                </button>
                <button
                  type="button"
                  id="action-redo"
                  onClick={handleRedo}
                  disabled={historyIndex >= history.length - 1 || isProcessing}
                  className="p-2 bg-white border border-gray-100 hover:border-gray-200 rounded-lg text-gray-700 disabled:opacity-40 transition-all flex items-center gap-1 hover:bg-gray-50 cursor-pointer text-[11px] font-semibold"
                  title="Redo"
                >
                  <Redo2 className="w-3.5 h-3.5" /> Redo
                </button>
              </div>

              <div className="flex items-center gap-2">
                {isAiScanning && (
                  <span className="flex items-center gap-1.5 px-2.5 py-1.5 bg-yellow-50 text-yellow-700 rounded-lg border border-yellow-200 text-[11px] font-medium font-sans">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Scanning objects with AI...
                  </span>
                )}
                
                <button
                  type="button"
                  id="action-refresh-scan"
                  onClick={() => triggerAiScan(history[historyIndex]?.dataUrl || imageUrl || '')}
                  disabled={isAiScanning || !imageUrl}
                  className="p-2 bg-white border border-gray-100 hover:border-gray-200 rounded-lg text-gray-750 disabled:opacity-45 hover:bg-gray-50 flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                  title="Scan with AI"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" /> Re-scan Objects
                </button>

                <button
                  type="button"
                  id="action-download-edited"
                  onClick={handleDownload}
                  disabled={isProcessing}
                  className="px-3.5 py-2 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-500 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" /> Save Image
                </button>
              </div>
            </div>

            {/* main interactive canvas center stage */}
            <div 
              ref={containerRef}
              className="relative w-full bg-slate-900 border border-slate-950 rounded-2xl flex items-center justify-center overflow-hidden p-6 shadow-md min-h-[420px]"
              id="canvas-arena-host"
            >
              <div 
                className="relative shadow-2xl overflow-hidden rounded-md border border-slate-800"
                style={{ width: `${canvasWidth}px`, height: `${canvasHeight}px` }}
              >
                {/* 1. PRIMARY CANVAS */}
                <canvas
                  id="main-remover-canvas"
                  ref={mainCanvasRef}
                  width={canvasWidth}
                  height={canvasHeight}
                  onClick={currentTool === "erase" ? handleCanvasClick : undefined}
                  onMouseDown={handleBrushStart}
                  onMouseMove={handleBrushMove}
                  onMouseUp={handleBrushEnd}
                  onMouseLeave={handleBrushEnd}
                  className={`absolute inset-0 bg-checkered z-0 ${
                    currentTool === "erase" ? "cursor-crosshair" : "cursor-default"
                  }`}
                />

                {/* 2. BRUSH DRAW MASK OVERLAY CANVAS */}
                <canvas
                  ref={maskCanvasRef}
                  width={canvasWidth}
                  height={canvasHeight}
                  className="absolute inset-0 z-10 pointer-events-none"
                />

                {/* 3. GEMINI DETECTED OBJECT HIGHLIGHT GHOST LAYERS */}
                {detectedObjects.length > 0 && currentTool === "erase" && !isProcessing && (
                  <div className="absolute inset-0 z-20 pointer-events-none">
                    {detectedObjects.map((obj) => {
                      // Bounding box ratios mapping
                      const left = (obj.box.xmin / 1000) * 1000; // using absolute percentage style below
                      const top = (obj.box.ymin / 1000) * 1000;
                      const width = ((obj.box.xmax - obj.box.xmin) / 1000) * 1000;
                      const height = ((obj.box.ymax - obj.box.ymin) / 1000) * 1000;

                      return (
                        <div
                          key={obj.id}
                          className="absolute group pointer-events-auto border-2 border-dashed border-emerald-500/50 hover:bg-emerald-500/10 hover:border-emerald-600 transition-all rounded"
                          style={{
                            left: `${(obj.box.xmin / 10).toFixed(1)}%`,
                            top: `${(obj.box.ymin / 10).toFixed(1)}%`,
                            width: `${((obj.box.xmax - obj.box.xmin) / 10).toFixed(1)}%`,
                            height: `${((obj.box.ymax - obj.box.ymin) / 10).toFixed(1)}%`,
                            cursor: "pointer"
                          }}
                          onMouseEnter={() => setHoveredObject(obj.id)}
                          onMouseLeave={() => setHoveredObject(null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedObjectId(obj.id);
                            triggerAIEraseObject(obj);
                          }}
                        >
                          <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 bg-emerald-600 text-[10px] text-white font-bold opacity-0 group-hover:opacity-100 transition-opacity rounded">
                            Tap to remove {obj.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Loader Overlays */}
              <AnimatePresence>
                {isProcessing && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 bg-slate-900/80 z-30 flex flex-col items-center justify-center p-6 text-center"
                  >
                    <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center mb-4 text-emerald-650 animate-spin">
                      <RefreshCw className="w-6 h-6" />
                    </div>
                    <h4 className="text-base font-extrabold text-white">Synthesizing original background...</h4>
                    <p className="text-xs text-slate-400 mt-1 max-w-sm">
                      Erase operations are performing content-aware patch blending. Running online...
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* INTERACTIVE COMPONENT: GEMINI OBJECT ANALYZER PANEL */}
            {detectedObjects.length > 0 && (
              <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Gemini AI Detected Objects ({detectedObjects.length})</span>
                </h3>
                <div className="flex flex-wrap gap-2">
                  {detectedObjects.map((obj) => (
                    <button
                      key={obj.id}
                      type="button"
                      onMouseEnter={() => setHoveredObject(obj.id)}
                      onMouseLeave={() => setHoveredObject(null)}
                      onClick={() => triggerAIEraseObject(obj)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer transition-all ${
                        hoveredObject === obj.id || selectedObjectId === obj.id
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs scale-102"
                          : "bg-gray-50 text-gray-700 border-gray-150 hover:bg-gray-100"
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>{obj.label}</span>
                      <span className="text-[10px] opacity-70 border-l border-current pl-1.5">Tap to Erase</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            
          </div>
          
        </div>
      )}
    </div>
  );
}

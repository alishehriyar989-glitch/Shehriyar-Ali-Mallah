export type ToolType = 'erase' | 'select-background' | 'brush' | 'magic-wand' | 'lasso' | 'rectangle';

export interface BoundingBox {
  ymin: number; // 0 to 1000
  xmin: number; // 0 to 1000
  ymax: number; // 0 to 1000
  xmax: number; // 0 to 1000
}

export interface DetectedObject {
  id: string;
  label: string;
  box: BoundingBox;
}

export interface HistoryItem {
  id: string;
  dataUrl: string;
  description: string;
  timestamp: number;
}

export type BackgroundMode = 'original' | 'replace-text' | 'replace-image' | 'replace-color';

export interface EditorSettings {
  brushSize: number;
  sensitivity: number;
  backgroundColor: string;
  promptText: string;
  replaceImageFile: File | null;
  replaceImageUrl: string | null;
}

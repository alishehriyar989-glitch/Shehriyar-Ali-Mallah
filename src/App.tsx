/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import CanvasEditor from "./components/CanvasEditor";

export default function App() {
  return (
    <div className="min-h-screen bg-[#fafaf9] text-gray-900 flex flex-col selection:bg-emerald-100 selection:text-emerald-950 font-sans">
      
      {/* Structural Main Workspace Panel Container */}
      <main className="flex-1 w-full flex flex-col justify-start">
        <CanvasEditor />
      </main>

      {/* Humble Footer containing no technical slop / credit lines */}
      <footer className="w-full bg-[#f5f5f4] border-t border-gray-100 py-6 mt-16 text-center text-xs text-gray-400 font-sans">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>&copy; {new Date().getFullYear()} All Remover. All rights reserved.</span>
          <div className="flex items-center gap-6 font-semibold">
            <span className="text-gray-500">Online AI Inpainter Enabled</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Save } from 'lucide-react';

interface SignatureCanvasProps {
  onSave: (dataUrl: string) => Promise<void> | void;
  saving?: boolean;
}

export function SignatureCanvas({ onSave, saving = false }: SignatureCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);

  const setupCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    canvas.height = Math.max(160, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  useEffect(() => {
    setupCanvas();
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    setDrawing(false);
  };

  const handleClear = () => {
    setupCanvas();
    setHasStroke(false);
  };

  const handleSaveClick = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) return;
    const pngDataUrl = canvas.toDataURL('image/png');
    await onSave(pngDataUrl);
  };

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-slate-300 bg-[#FFFFFF] p-2">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ touchAction: 'none' }}
          className="h-44 w-full cursor-crosshair rounded border border-dashed border-slate-300 bg-[#FFFFFF]"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-[#334155]">
          Gunakan jari, stylus, atau mouse pada kotak di atas untuk membuat tanda tangan digital (PNG).
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleClear}
            disabled={saving}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-50"
          >
            <Eraser size={16} strokeWidth={1.5} />
            <span>Hapus</span>
          </button>
          <button
            type="button"
            onClick={handleSaveClick}
            disabled={!hasStroke || saving}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
          >
            <Save size={16} strokeWidth={1.5} />
            <span>{saving ? 'Menyimpan...' : 'Simpan Tanda Tangan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useRef } from 'react';

type UploadPLYProps = {
  onLoad: (url: string, fileName: string) => void;
  isCustom?: boolean;
  onReset?: () => void;
};

export default function UploadPLY({ onLoad, isCustom, onReset }: UploadPLYProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    onLoad(url, file.name);
    e.target.value = '';
  }

  return (
    <div className="fixed bottom-4 left-4 z-20 flex items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept=".ply"
        onChange={handleFile}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="rounded-full border border-white/20 bg-black/65 px-4 py-1.5 text-xs font-medium text-white backdrop-blur-md transition hover:border-white/40 hover:bg-white/15"
      >
        Upload .ply
      </button>
      {isCustom && onReset && (
        <button
          type="button"
          onClick={onReset}
          className="rounded-full border border-white/15 bg-black/65 px-3.5 py-1.5 text-xs font-medium text-zinc-300 backdrop-blur-md transition hover:border-white/30 hover:bg-white/10 hover:text-white"
        >
          Reset
        </button>
      )}
    </div>
  );
}

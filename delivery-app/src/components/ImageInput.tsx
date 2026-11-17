import { useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { uploadImage } from '@/lib/upload';
import { Spinner, useToast } from './ui';

export function ImageInput({ value, onChange, folder, className = 'h-28 w-28' }: {
  value: string | null; onChange: (url: string | null) => void; folder: string; className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <div className={`relative overflow-hidden rounded-xl bg-stone-100 ring-1 ring-stone-200 ${className}`}>
      {value && <img src={value} alt="" className="h-full w-full object-cover" />}
      <label className={`absolute inset-0 flex cursor-pointer items-center justify-center ${value ? 'bg-black/0 hover:bg-black/30' : ''}`}>
        {busy ? <Spinner /> : !value && <ImagePlus className="h-6 w-6 text-stone-400" />}
        <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          try { onChange(await uploadImage(f, folder)); } catch (err) { toast((err as Error).message, 'error'); } finally { setBusy(false); }
        }} />
      </label>
      {value && (
        <button type="button" onClick={() => onChange(null)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 shadow" aria-label="Remove image">
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

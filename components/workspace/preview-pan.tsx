import { Hand } from 'lucide-react';
import { Toggle } from '../ui/toggle';
import './preview-pan.css';

export function PreviewPanButton({ active, onChange }: { active: boolean; onChange: (active: boolean) => void }) {
  return <Toggle type="button" variant="outline" size="sm" className="preview-pan-button" pressed={active}
    onPressedChange={onChange} aria-label="Pan" hint="Drag to move the canvas. Hold Space to pan with any tool.">
    <Hand aria-hidden />
  </Toggle>;
}

export function PreviewPanHint({ text }: { text: string }) {
  return <p className="preview-pan-hint" role="status">{text}</p>;
}

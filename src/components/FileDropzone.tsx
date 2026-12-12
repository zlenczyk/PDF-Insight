import { useRef, useState, type DragEvent } from 'react';

interface Props {
  onFile: (file: File) => void;
  disabled?: boolean;
}

/** Wybór pliku przyciskiem (dostępny z klawiatury) albo przeciągnięciem na pole. */
export function FileDropzone({ onFile, disabled = false }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !disabled) onFile(file);
  }

  return (
    <div
      className={`dropzone${dragging ? ' dropzone--active' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <p>Przeciągnij plik PDF tutaj albo</p>
      <button type="button" onClick={() => inputRef.current?.click()} disabled={disabled}>
        Wybierz plik PDF
      </button>
      <p className="hint">Maks. 10 MB. Tekst z pliku trafia do analizy AI.</p>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Reset, żeby ponowny wybór tego samego pliku też wywołał onChange.
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </div>
  );
}

/** Word-by-word copy with correct spacing; blur reveal driven by MotionPage / GSAP. */
export function TextGenerateEffect({
  words,
  className = "",
}: {
  words: string;
  className?: string;
}) {
  const parts = words.trim().split(/\s+/).filter(Boolean);
  return (
    <p className={`text-generate ${className}`.trim()} aria-label={words}>
      {parts.map((word, i) => (
        <span key={`${i}-${word}`} className="text-generate__word">
          {word}
        </span>
      ))}
    </p>
  );
}

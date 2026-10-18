'use client';

// Trovida: the "T" mark (serif 600, white on an ink tile, radius 6), the same
// mark the Trovida owner dashboard uses. Replaces the Postiz logo (VIS-24).
export const Logo = () => {
  return (
    <div className="mt-[8px] flex justify-center">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="32"
        height="32"
        viewBox="0 0 32 32"
        role="img"
        aria-label="Trovida"
      >
        <rect width="32" height="32" rx="6" fill="#16120F" />
        <text
          x="16"
          y="23"
          textAnchor="middle"
          fontFamily="Newsreader, Georgia, 'Times New Roman', serif"
          fontWeight="600"
          fontSize="20"
          fill="#FFFFFF"
        >
          T
        </text>
      </svg>
    </div>
  );
};

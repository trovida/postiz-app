import React from 'react';

// Trovida: the "T" mark and wordmark, replacing the Postiz logo text (VIS-24).
export const LogoTextComponent = () => {
  return (
    <svg
      width="132"
      height="32"
      viewBox="0 0 132 32"
      xmlns="http://www.w3.org/2000/svg"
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
      <text
        x="42"
        y="23"
        fontFamily="Newsreader, Georgia, 'Times New Roman', serif"
        fontWeight="600"
        fontSize="22"
        fill="currentColor"
      >
        Trovida
      </text>
    </svg>
  );
};

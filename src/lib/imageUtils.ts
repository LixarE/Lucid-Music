export const generatePlaylistCover = async (imageUrls: string[]): Promise<string | null> => {
  if (!imageUrls || imageUrls.length === 0) return null;
  
  // We need up to 4 images for the collage grid
  const images = [...Array(4)].map((_, i) => imageUrls[i % imageUrls.length]);

  return new Promise((resolve) => {
    let isResolved = false;
    const safeResolve = (val: string | null) => {
      if (!isResolved) {
        isResolved = true;
        resolve(val);
      }
    };

    // Safety timeout: never hang forever on slow or blocked image loads
    const timer = setTimeout(() => {
      safeResolve(images[0] || null);
    }, 4000);

    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      clearTimeout(timer);
      safeResolve(images[0]);
      return;
    }

    let loadedCount = 0;
    const imgElements = images.map(url => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      return img;
    });

    const drawGrid = () => {
      clearTimeout(timer);
      try {
        const size = 300;
        const positions = [
          [size, 0],   // Top Right
          [0, 0],      // Top Left
          [0, size],   // Bottom Left
          [size, size] // Bottom Right
        ];

        let drawnAny = false;
        for (let i = 0; i < 4; i++) {
          const img = imgElements[i];
          const [x, y] = positions[i];
          if (img.complete && img.naturalWidth > 0) {
            try {
              ctx.drawImage(img, x, y, size, size);
              drawnAny = true;
            } catch (drawErr) {
              console.warn('Canvas drawImage error for collage:', drawErr);
            }
          }
        }

        if (!drawnAny) {
          safeResolve(images[0]);
          return;
        }

        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        safeResolve(dataUrl);
      } catch (err) {
        console.warn('Failed to export canvas to data URI (fallback to first image):', err);
        safeResolve(images[0]);
      }
    };

    imgElements.forEach(img => {
      img.onload = () => {
        loadedCount++;
        if (loadedCount === 4) drawGrid();
      };
      img.onerror = () => {
        loadedCount++;
        if (loadedCount === 4) drawGrid();
      };
    });
  });
};

export const FALLBACK_ART = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200' fill='none'%3E%3Crect width='200' height='200' rx='20' fill='%23111128'/%3E%3Ccircle cx='100' cy='100' r='50' stroke='%233d5eff' stroke-width='4' fill='none'/%3E%3Ccircle cx='100' cy='100' r='15' fill='%233d5eff'/%3E%3Ccircle cx='100' cy='100' r='6' fill='white'/%3E%3C/svg%3E";

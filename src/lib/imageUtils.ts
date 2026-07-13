export const generatePlaylistCover = async (imageUrls: string[]): Promise<string | null> => {
  if (!imageUrls || imageUrls.length === 0) return null;
  
  // We need exactly 4 images for the collage grid, repeating if necessary
  const images = [...Array(4)].map((_, i) => imageUrls[i % imageUrls.length]);

  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve(images[0]);
      return;
    }

    let loadedCount = 0;
    const imgElements = images.map(url => {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // Important for fetching external images to canvas
      img.src = url;
      return img;
    });

    const drawGrid = () => {
      // 2x2 grid
      const size = 300;
      
      // Top Left (Pic2)
      ctx.drawImage(imgElements[1], 0, 0, size, size);
      // Top Right (Pic1)
      ctx.drawImage(imgElements[0], size, 0, size, size);
      // Bottom Left (Pic3)
      ctx.drawImage(imgElements[2], 0, size, size, size);
      // Bottom Right (Pic4)
      ctx.drawImage(imgElements[3], size, size, size, size);

      try {
        // Export to a highly compressed jpeg Data URI to save DB space
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        resolve(dataUrl);
      } catch (err) {
        console.error('Failed to export canvas to data URI (likely CORS issue):', err);
        // Fallback to the first image if CORS blocks canvas read
        resolve(images[0]);
      }
    };

    imgElements.forEach(img => {
      img.onload = () => {
        loadedCount++;
        if (loadedCount === 4) drawGrid();
      };
      img.onerror = () => {
        loadedCount++; // Count errors too so it eventually resolves
        if (loadedCount === 4) drawGrid();
      };
    });
  });
};

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossibile leggere l’immagine selezionata."));
    };
    image.src = url;
  });
}

export async function compressImageToWebP(file, options = {}) {
  if (!file?.type?.startsWith("image/")) {
    throw new Error("Seleziona un file immagine valido.");
  }

  const maxWidth = Number(options.maxWidth || 960);
  const maxHeight = Number(options.maxHeight || 1200);
  const quality = Number(options.quality ?? 0.82);

  let source;
  let sourceWidth;
  let sourceHeight;
  let closeSource = null;

  if (typeof createImageBitmap === "function") {
    try {
      source = await createImageBitmap(file, { imageOrientation: "from-image" });
      sourceWidth = source.width;
      sourceHeight = source.height;
      closeSource = () => source.close?.();
    } catch {
      source = null;
    }
  }

  if (!source) {
    source = await loadImageElement(file);
    sourceWidth = source.naturalWidth || source.width;
    sourceHeight = source.naturalHeight || source.height;
  }

  const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    closeSource?.();
    throw new Error("Il browser non riesce a elaborare l’immagine.");
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#111111";
  context.fillRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);
  closeSource?.();

  const encode = q => new Promise(resolve => canvas.toBlob(resolve, "image/webp", q));
  let blob = await encode(quality);
  const target = Number(options.targetBytes || 0);
  if (target > 0) {
    for (const q of [0.72, 0.64, 0.56]) {
      if (!blob || blob.size <= target) break;
      blob = await encode(q);
    }
    for (let attempt=0; blob && blob.size>target && attempt<5; attempt++) {
      const copy=document.createElement("canvas");
      copy.width=canvas.width;copy.height=canvas.height;
      const copyCtx=copy.getContext("2d");
      if (!copyCtx) break;
      copyCtx.drawImage(canvas,0,0);
      const ratio=Math.max(0.55,Math.min(0.88,Math.sqrt(target/blob.size)*0.95));
      canvas.width=Math.max(1,Math.round(copy.width*ratio));
      canvas.height=Math.max(1,Math.round(copy.height*ratio));
      const resized=canvas.getContext("2d",{alpha:false});
      if(!resized)break;
      resized.imageSmoothingEnabled=true;resized.imageSmoothingQuality="high";
      resized.drawImage(copy,0,0,canvas.width,canvas.height);
      copy.width=copy.height=1;
      blob=await encode(0.68);
    }
  }

  if (!blob || blob.type !== "image/webp") {
    throw new Error("Conversione WebP non riuscita.");
  }

  return {
    blob,
    width: canvas.width,
    height: canvas.height,
    originalBytes: file.size,
    compressedBytes: blob.size,
  };
}

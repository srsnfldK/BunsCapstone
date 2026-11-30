// Receipt reader for PantrySync (R7)
// Reads the text from a receipt image.
//
// Right now this uses Tesseract.js, a free OCR library that runs in the browser
// (loaded from a CDN in receipt.html). Our design doc plans Google Cloud Vision.
// To switch, replace the body of readReceiptText with a call to a backend route
// that sends the image to Vision and returns its text. Nothing else changes:
// the parser and the page only use what this function returns.

// Big phone photos are slow to read; shrink them to this width first
const MAX_WIDTH = 2000;

// Shrink large images on a canvas before reading (faster, same accuracy)
async function prepareImage(blob) {
    const url = URL.createObjectURL(blob);

    try {
        const image = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("This image could not be opened. Try a JPG or PNG photo."));
            img.src = url;
        });

        const scale = Math.min(1, MAX_WIDTH / image.naturalWidth);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);

        return canvas;
    } finally {
        URL.revokeObjectURL(url);
    }
}

// Friendly names for the reader's progress steps
const STEP_NAMES = {
    "loading tesseract core": "Loading the receipt reader...",
    "initializing tesseract": "Starting the receipt reader...",
    "loading language traineddata": "Loading English text data...",
    "initializing api": "Getting ready...",
    "recognizing text": "Reading the receipt..."
};

// image: a File or Blob. onProgress(stepName, fraction 0-1)
// Returns the receipt's text as one string.
export async function readReceiptText(image, onProgress = () => {}) {
    if (typeof window.Tesseract === "undefined") {
        throw new Error(
            "The receipt reader couldn't load. Check your internet connection, " +
            "or use \"Paste text instead\"."
        );
    }

    const canvas = await prepareImage(image);

    const { data } = await window.Tesseract.recognize(canvas, "eng", {
        logger: (message) => {
            const step = STEP_NAMES[message.status];

            if (step) {
                onProgress(step, message.progress || 0);
            }
        }
    });

    return data.text;
}

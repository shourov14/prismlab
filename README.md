<div align="center">
  <img src="brand-assets/PrismLab_Full_Logo.png" alt="PrismLab logo" width="400" />
  <h1>PrismLab v1.0</h1>
  <p><strong>Digital Image Processing Studio</strong></p>
  <p>A practical web workspace for exploring, applying, and understanding digital image processing techniques.</p>
  <p><a href="https://prismlab.nullproduction.site">Open PrismLab</a></p>
</div>

---

## Overview

**PrismLab** is a web-based Digital Image Processing (DIP) application developed with Python, Flask, OpenCV, NumPy, HTML, CSS, and JavaScript. It brings common DIP laboratory techniques into one interactive workspace. Users can upload an image, choose an operation, inspect the processed result, analyze image statistics and histograms, and export the output.

PrismLab is designed for learning, laboratory demonstrations, and hands-on experimentation with image-processing concepts.

## Main features

- Image upload from desktop and mobile browsers (JPG, PNG, and WEBP; up to 20 MB per image).
- Main canvas with original and processed image previews.
- Thirteen navigation areas: one Overview workspace and twelve dedicated DIP labs.
- Adjustable processing controls for supported operations.
- Automatic image statistics and grayscale/RGB histogram analysis.
- Histogram matching using a separately uploaded reference image.
- Undo, Redo, and selectable processing history.
- PNG export of the latest processed result.
- Responsive desktop and mobile interface.
- Installable Progressive Web App (PWA) support in compatible browsers.

## The 13 navigation areas

| # | Area | Main techniques |
|---:|---|---|
| 1 | **Overview / Quick Actions** | Grayscale, Negative, Histogram Equalization, and Canny Edge Map. |
| 2 | **Color Space Lab** | Grayscale, HSV, LAB, and YCrCb conversion and previews. |
| 3 | **Pixel & Quantization** | Spatial sampling, quantization, and binary thresholding. |
| 4 | **Noise & Filtering** | Gaussian noise, Gaussian blur, and median filtering. |
| 5 | **Image Enhancement** | Brightness, contrast, gamma correction, negative, histogram equalization, and CLAHE. |
| 6 | **Histogram Lab** | Histogram equalization, CLAHE, negative, histogram analysis, and histogram matching. |
| 7 | **Transform Studio** | Rotation, horizontal/vertical flip, resize, crop, and interpolation. |
| 8 | **Spatial Filtering** | Mean, Gaussian, median, and bilateral filters. |
| 9 | **Edge Detection** | Sobel, Prewitt, Roberts, and Canny. |
| 10 | **Image Segmentation** | Global thresholding, adaptive Gaussian thresholding, Otsu thresholding, K-Means, and connected components. |
| 11 | **Morphology Lab** | Erosion, dilation, opening, closing, and skeletonization. |
| 12 | **Frequency & Compression** | FFT low-pass/high-pass filtering and JPEG quality demonstration. |
| 13 | **Feature Extraction** | Harris corner detection, ORB keypoints, and contour detection. |

### Selected algorithm details

- **Adaptive Gaussian Thresholding:** Uses OpenCV's `cv2.ADAPTIVE_THRESH_GAUSSIAN_C` with binary thresholding. A local threshold is calculated from a Gaussian-weighted neighbourhood.
- **Otsu Thresholding:** Automatically selects a global threshold based on the grayscale histogram.
- **K-Means:** Groups RGB pixels into a selected number of color clusters (2–8).
- **Histogram Matching:** Matches the source image's CIE LAB lightness (`L`) distribution to a reference image while retaining the source image's color-opponent channels.
- **Frequency filtering:** Uses a 2D Fast Fourier Transform (FFT), applies a circular low-pass or high-pass mask, and transforms the result back to the spatial domain.
- **JPEG compression:** Re-encodes an image at a selected JPEG quality to demonstrate lossy compression.

## Image analysis

PrismLab calculates and displays:

- Image width, height, and total pixel count.
- Mean grayscale intensity and standard deviation.
- A 32-bin grayscale histogram.
- Separate 32-bin Red, Green, and Blue histograms for color images.

All histograms cover the 0–255 intensity range. Each bin represents an 8-value intensity interval. Mean and standard deviation are calculated from the grayscale image; RGB histograms describe each color channel separately.

## Editing workflow and history

1. Upload an image.
2. Select a DIP area and choose an operation.
3. Adjust the available parameters.
4. Select **Apply operation** to process the current image.
5. Inspect the canvas, original/result previews, statistics, and histograms.
6. Continue editing, use Undo/Redo, restore a history entry, or export the result as PNG.

Operations are applied to the current processed result, allowing edits to be stacked. The original upload is retained as the first history entry. The browser keeps the original image and up to eight recent processing steps in memory for the current page session. History is cleared when the page is reloaded or a different image is uploaded.

Keyboard shortcuts: `Ctrl+Z` (Undo), `Ctrl+Y` or `Ctrl+Shift+Z` (Redo).

## How it works

PrismLab uses a frontend–backend architecture. JavaScript sends image data and operation parameters to Flask as JSON requests. Flask decodes the image with Pillow, converts it to a NumPy array, and uses OpenCV/NumPy to perform the selected operation. The backend returns the processed image as a PNG Base64 data URL, along with updated statistics and histograms.

```mermaid
flowchart TD
    A[User uploads an image] --> B[HTML, CSS, and JavaScript]
    B --> C[POST /analyze or POST /process]
    C --> D[Flask backend]
    D --> E[Pillow decodes the image]
    E --> F[NumPy image array]
    F --> G[OpenCV / NumPy processing]
    G --> H[Image statistics and histograms]
    H --> I[PNG encoded as Base64]
    I --> J[JSON response to browser]
    J --> K[Update canvas, previews, and Image Insights]
    K --> L[Processing History and PNG export]
```

## Technology stack

| Technology | Purpose |
|---|---|
| HTML5 and CSS3 | Interface structure, styling, and responsive layout. |
| JavaScript | Image upload, controls, API requests, previews, and editing history. |
| Python and Flask | Backend application and HTTP API. |
| OpenCV | Image processing and computer-vision operations. |
| NumPy | Pixel arrays and numerical calculations. |
| Pillow | Image decoding, conversion, and encoding. |
| Gunicorn | Production WSGI server. |
| GitHub | Source-code hosting and version control. |
| Render | Cloud hosting. |
| Cloudflare and Namecheap | DNS management and domain registration. |

## Project structure

```text
prismlab/
├── app.py
├── requirements.txt
├── render.yaml
├── .python-version
├── README.md
├── brand-assets/
│   └── PrismLab_Full_Logo.png
├── templates/
│   └── index.html
└── static/
    ├── app.js
    ├── style.css
    ├── manifest.webmanifest
    ├── prismlab-mark.svg
    ├── service-worker.js
    └── icons/
        ├── icon-192.png
        ├── icon-512.png
        ├── maskable-512.png
        └── apple-touch-icon.png
```

## Run locally

### Requirements

- Python 3.12.x (the repository specifies Python `3.12.11`).
- A modern web browser.

### Windows setup

```powershell
# Create and activate a virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt

# Start PrismLab
python app.py
```

Open `http://127.0.0.1:5000` in your browser. If PowerShell blocks activation, use Command Prompt and run `.venv\Scripts\activate` instead.

### Access from a phone on the same Wi-Fi

1. Keep the Flask application running on your computer.
2. Run `ipconfig` in Windows and find the computer's local IPv4 address.
3. Connect the phone and computer to the same Wi-Fi network.
4. Open `http://YOUR-PC-IP:5000` on the phone.
5. Allow Python through Windows Firewall on the private network if prompted.

## Deployment

The repository includes a `render.yaml` Blueprint configuration. It defines the Python runtime, dependency installation, Gunicorn start command, Singapore region, and `/health` health-check endpoint.

The deployed application is available at **[https://prismlab.nullproduction.site](https://prismlab.nullproduction.site)**. GitHub stores the source code, Render hosts the Flask application, Cloudflare manages DNS, and Namecheap is the domain registrar.

To deploy another copy, push the project files to GitHub, connect the repository to Render using **New → Blueprint**, and follow Render's custom-domain instructions. Copy DNS targets from the Render dashboard; do not guess them.

## Progressive Web App (PWA)

PrismLab includes a web app manifest, application icons, and a service worker. In a compatible browser, users can install PrismLab and open it in a standalone app window.

The service worker caches the application shell and static interface resources for reopening the interface after a successful visit. Image upload, analysis, and processing still require an internet connection because they use the Flask/OpenCV backend hosted on Render. Requests to `/analyze`, `/process`, and `/health` are not cached.

## API endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| `/` | GET | Serves the PrismLab interface. |
| `/analyze` | POST | Returns image statistics and grayscale/RGB histograms. |
| `/process` | POST | Runs the selected image-processing operation and returns the result and updated insights. |
| `/health` | GET | Health check for the hosting platform. |
| `/service-worker.js` | GET | Serves the PWA service worker at the site root. |

## Limitations and security

- PrismLab does not currently use a database or user-account system.
- Images are processed in memory and are not saved as permanent user records by the application.
- Undo/Redo history is kept in browser memory and is not retained after a page reload.
- Hosted image analysis and processing require an internet connection.
- Large images and intensive operations such as K-Means and FFT may require more processing time and memory.
- The Render Free service can spin down after inactivity, so the first request after a period without traffic may take longer.
- The current project does not include authentication or per-user rate limiting. Treat the public deployment as an educational demonstration and avoid uploading sensitive images.
- Never commit passwords, API tokens, private keys, or secret configuration files to GitHub.

## Project release

**PrismLab v1.0 — Digital Image Processing Studio**

Developed as a practical Digital Image Processing project for learning, experimentation, and laboratory demonstration.

---

<div align="center"><strong>PrismLab — Explore. Process. Analyze.</strong></div>

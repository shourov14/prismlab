# PrismLab V10 — Digital Image Processing Studio

A responsive Flask + OpenCV web application based on the concepts in DIP-Lab1 and DIP-Lab2.

## Included modules
- Image upload, preview, original/result comparison and PNG export
- Color space previews: Grayscale, HSV, LAB, YCrCb
- Pixel operations: sampling, quantization, binary thresholding
- Noise and filtering: Gaussian noise, Gaussian blur, median filtering
- Enhancement: brightness, contrast, gamma, negative, histogram equalization, CLAHE
- Transformations: rotate, horizontal/vertical flip, resize, crop
- Image insights: dimensions, mean intensity, standard deviation and histogram
- Responsive mobile module navigation
- V4 independently scrollable desktop sidebar so all Advanced Labs are reachable at normal zoom
- Visible selected/active styling for module operation choices and parameter controls
- Correct parameter-to-operation mapping when applying sliders and transform settings
- Improved canvas state: upload prompt is replaced by a fitted image after loading
- Better image sizing, touch targets and mobile spacing

## Run locally (Windows)
1. Install Python 3.10–3.12.
2. Extract the ZIP and open the folder in VS Code.
3. Open Terminal and run:

```bash
python -m venv .venv
.venv\\Scripts\\activate
pip install -r requirements.txt
python app.py
```

4. Open `http://127.0.0.1:5000` in your browser.

## Open on your phone
Your phone and computer must be connected to the same Wi-Fi network.
1. Run `ipconfig` in Windows Terminal and find your computer's IPv4 address.
2. Keep the Flask app running.
3. On your phone, open `http://YOUR-PC-IP:5000` (replace with the IPv4 address).

If Windows Firewall asks, allow Python on your private network.

## Notes
- The interface adapts automatically to desktop and mobile screen sizes.
- Processing is performed by the local Flask server. Images are not uploaded to a third-party cloud service.
- This is a learning-focused application, not a production deployment. Add authentication, HTTPS, upload limits and deployment hardening before exposing it to the public internet.


## V5 — Image Insights
- Image Insights are calculated automatically as soon as an image is uploaded.
- Mean intensity and standard deviation are calculated from the grayscale intensity image (0–255).
- The 32-bin grayscale histogram is rendered immediately and refreshed after each processing operation.
- Reset restores the original image and recalculates its statistics.
- Histogram bars show intensity ranges and pixel counts on hover.


## V6 — RGB Histogram Analysis
- Added separate 32-bin Red, Green and Blue histograms alongside the existing 32-bin grayscale intensity histogram.
- Each RGB channel uses the 0–255 intensity range with 8 intensity levels per bin.
- Histograms update immediately on upload and after each processing operation or reset.
- Red, green and blue bars use distinct channel colors and tooltips show each bin's intensity range and pixel count.


## V7 — Histogram Matching
- Added a Histogram Matching operation to the Histogram Lab.
- Users can upload a separate reference image (JPG, PNG or WEBP, maximum 20 MB).
- Matching uses the CIE LAB lightness (L) channel to align source brightness distribution with the reference while retaining the source image's color channels.
- Reference preview, filename and remove control are available in the module panel.
- The operation returns a new processed image and refreshes grayscale and RGB Image Insights.
- The Flask request-size limit was increased to support two base64-encoded images in one matching request.


## V8 — Undo, Redo & Processing History

V8 adds an in-session edit history while retaining the existing DIP modules and Histogram Matching.

### New capabilities
- Undo the latest processing operation and redo it later.
- Select any visible timeline entry to restore that exact image state.
- Start a new edit after Undo; the abandoned redo branch is removed automatically.
- Reset returns to the original uploaded image while keeping later steps available through Redo.
- Keyboard shortcuts: `Ctrl+Z` (Undo), `Ctrl+Y` or `Ctrl+Shift+Z` (Redo).
- A new image starts a fresh history. The original image plus up to 8 recent processing steps are retained in the current browser session.
- Operations now stack on the current processed result, making multi-step editing meaningful.

History is kept in browser memory and is cleared when the page is reloaded or a different image is uploaded. The original uploaded image remains available as the first timeline entry.

### Run
```bash
pip install -r requirements.txt
python app.py
```
Then open `http://127.0.0.1:5000`.


## V9 — Studio UI refinement

V9 is a visual and responsive-interface update built on the V8 source project. Existing processing operations, module IDs, API routes, histogram analysis, histogram matching, and undo/redo behavior are retained.

### Interface improvements
- Refined dark studio theme with a more consistent visual hierarchy, spacing, typography and panel treatment.
- Updated desktop sidebar, active-module styling, top bar, workspace header and export action.
- Improved canvas toolbar, checkerboard preview stage, Original/Processed preview cards and processing-history presentation.
- Refined module cards, range controls, numeric fields, dropdowns, selected-operation states and Apply/Reset actions.
- Improved Image Insights cards and grayscale/RGB histogram presentation.
- Updated mobile top bar and sticky horizontal module navigation; the active module scrolls into view automatically.
- Reworked mobile spacing and touch targets for the workspace, controls, history and insights.
- Added reduced-motion support and clearer keyboard focus outlines.

### Compatibility
V9 preserves the V8 Flask routes and existing JavaScript operation flow. The update is intended as a UI refinement, not a change to image-processing algorithms.

### Run
```bash
pip install -r requirements.txt
python app.py
```
Then open `http://127.0.0.1:5000`.


## V10 — PrismLab brand identity

V10 updates the application identity from PhotoLab to PrismLab, using the user's approved PrismLab name and a prism-inspired visual mark. Existing image-processing modules, API routes, histogram analysis, histogram matching, and Undo/Redo behavior are retained.

### Branding updates
- Updated the browser title, desktop sidebar brand, mobile header, footer and in-app Histogram Matching helper text to PrismLab.
- Added a custom scalable SVG prism mark for the sidebar, mobile header and browser favicon.
- Updated exported image filenames to `prismlab-result.png`.
- Included the full PrismLab logo artwork in `brand-assets/PrismLab_Full_Logo.png` for use in presentations and project documentation.

### Run
```bash
pip install -r requirements.txt
python app.py
```
Then open `http://127.0.0.1:5000`.


## Production deployment (Render)

This repository includes a `render.yaml` Blueprint for a starter deployment. It uses Gunicorn rather than Flask's development server, pins the runtime to Python 3.12.11, and exposes `/health` for health checks.

### Deploy from GitHub
1. Create a new **private** GitHub repository named `prismlab` (or another name you prefer).
2. Upload the contents of this project folder to the repository root. Do not upload the ZIP as a ZIP file; upload the extracted files and folders.
3. In Render, choose **New → Blueprint** and connect the GitHub repository. Render reads `render.yaml` and creates the web service. If using **New → Web Service** instead, choose Python 3, set Build Command to `pip install -r requirements.txt`, and Start Command to `gunicorn --workers 1 --threads 4 --timeout 120 app:app`. Set Health Check Path to `/health`.
4. Wait for the first deploy and test the generated `*.onrender.com` URL, including image upload, processing, histogram analysis, matching, and Undo/Redo.
5. In the Render service's **Settings → Custom Domains**, add `prismlab.nullproduction.site`. Render will show the DNS target for the subdomain.
6. In Namecheap, open **Domain List → Manage → Advanced DNS** for `nullproduction.site`. Add a CNAME record with Host `prismlab` and Value set to the exact Render hostname shown in the dashboard (for example, `your-service.onrender.com`). Do not guess the target. Remove only conflicting records for the `prismlab` host; leave unrelated records and the root `@` record unchanged.
7. Return to Render and verify the custom domain. Wait for DNS propagation and automatic HTTPS issuance, then test `https://prismlab.nullproduction.site`.

### Important deployment notes
- The free Render web service is suitable for an initial test, not guaranteed always-on production use. Free services spin down after 15 minutes without inbound traffic and may take about a minute to wake up.
- The application currently processes images in memory and does not save uploaded images to a permanent file store. Do not add persistent user data without designing appropriate storage and privacy controls.
- Image-processing workloads such as K-Means and FFT can use substantial memory/CPU. Test with smaller images first and monitor Render logs/resources.
- The current application has no user authentication or per-user rate limiting. Treat the first deployment as a public demo; do not publish sensitive/private images or expose it to heavy untrusted use. Add abuse protection before promoting it as a public production service.
- Keep GitHub and hosting account credentials private. Never commit passwords, API tokens, private keys, or `.env` files.


## Progressive Web App (PWA)

PrismLab includes a web app manifest, Android-ready app icons, and a root-scoped service worker. Open the deployed HTTPS site in Chrome on Android and choose **Install app** (or use the browser menu if the install button is not offered).

The service worker caches the application shell and static interface assets so the workspace can reopen offline after the first successful visit. Image upload analysis and image-processing operations still require an internet connection because they are handled by the Flask/OpenCV service on Render. API requests (`/analyze`, `/process`, and `/health`) are deliberately not cached.

The PWA install prompt is browser-controlled and is shown only when the browser considers the site installable. The in-app Install app button invokes the native prompt when available and otherwise explains the Chrome menu fallback.

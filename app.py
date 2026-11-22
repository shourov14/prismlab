import os
from flask import Flask, render_template, request, jsonify, send_file
from PIL import Image, ImageEnhance, ImageOps, ImageFilter
import numpy as np
import cv2, io, base64

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 60 * 1024 * 1024  # Allows two images up to 20 MB each after base64 encoding

def decode_image(data):
    raw = base64.b64decode(data.split(",", 1)[1] if "," in data else data)
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    return np.array(im)

def encode_image(arr):
    arr = np.asarray(arr)
    if arr.dtype != np.uint8:
        arr = np.clip(arr, 0, 255).astype(np.uint8)
    im = Image.fromarray(arr)
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

def histogram_match_luminance(source_rgb, reference_rgb):
    """Match source lightness to a reference image while preserving source colors."""
    source_lab = cv2.cvtColor(np.asarray(source_rgb, dtype=np.uint8), cv2.COLOR_RGB2LAB)
    reference_lab = cv2.cvtColor(np.asarray(reference_rgb, dtype=np.uint8), cv2.COLOR_RGB2LAB)

    source_lightness = source_lab[:, :, 0]
    reference_lightness = reference_lab[:, :, 0]

    source_values, source_counts = np.unique(source_lightness, return_counts=True)
    reference_values, reference_counts = np.unique(reference_lightness, return_counts=True)

    source_cdf = np.cumsum(source_counts, dtype=np.float64)
    source_cdf /= source_cdf[-1]
    reference_cdf = np.cumsum(reference_counts, dtype=np.float64)
    reference_cdf /= reference_cdf[-1]

    mapped_values = np.interp(source_cdf, reference_cdf, reference_values)
    lookup_table = np.interp(
        np.arange(256), source_values, mapped_values
    ).clip(0, 255).round().astype(np.uint8)

    source_lab[:, :, 0] = lookup_table[source_lightness]
    return cv2.cvtColor(source_lab, cv2.COLOR_LAB2RGB)


def calculate_image_insights(arr):
    """Return grayscale statistics plus 32-bin RGB channel histograms."""
    image = np.asarray(arr)
    if image.ndim == 2:
        gray = np.clip(image, 0, 255).astype(np.uint8, copy=False)
        rgb_channels = None
    else:
        image = np.clip(image, 0, 255).astype(np.uint8, copy=False)
        rgb_channels = image[:, :, :3]
        gray = cv2.cvtColor(rgb_channels, cv2.COLOR_RGB2GRAY)

    histogram = np.histogram(gray, bins=32, range=(0, 256))[0].astype(int).tolist()
    channel_histograms = {}
    if rgb_channels is not None:
        for index, name in enumerate(("red", "green", "blue")):
            channel_histograms[name] = np.histogram(
                rgb_channels[:, :, index], bins=32, range=(0, 256)
            )[0].astype(int).tolist()

    stats = {
        "width": int(gray.shape[1]),
        "height": int(gray.shape[0]),
        "mean": round(float(np.mean(gray)), 2),
        "std": round(float(np.std(gray)), 2),
        "pixels": int(gray.size),
        "channels": 1 if rgb_channels is None else int(rgb_channels.shape[2]),
    }
    return stats, histogram, channel_histograms


@app.route("/")
def home():
    return render_template("index.html")


@app.get("/health")
def health():
    """Lightweight health endpoint for the hosting platform."""
    return jsonify({"status": "ok", "service": "PrismLab"}), 200

@app.get("/service-worker.js")
def service_worker():
    """Serve the PWA service worker at the site root so it can control the app scope."""
    response = send_file(
        os.path.join(app.root_path, "static", "service-worker.js"),
        mimetype="application/javascript",
        max_age=0,
    )
    response.headers["Cache-Control"] = "no-cache"
    response.headers["Service-Worker-Allowed"] = "/"
    return response

@app.post("/analyze")
def analyze():
    """Analyze an uploaded image without changing its pixels."""
    try:
        payload = request.get_json(force=True)
        arr = decode_image(payload["image"])
        stats, histogram, channel_histograms = calculate_image_insights(arr)
        return jsonify({
            "stats": stats,
            "histogram": histogram,
            "channel_histograms": channel_histograms,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.post("/process")
def process():
    try:
        payload = request.get_json(force=True)
        arr = decode_image(payload["image"])
        op = payload.get("operation", "original")
        p = payload.get("params", {})
        rgb = arr.copy()
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)

        if op == "grayscale":
            out = cv2.cvtColor(gray, cv2.COLOR_GRAY2RGB)
        elif op == "hsv":
            out = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
            out = cv2.cvtColor(out, cv2.COLOR_HSV2RGB)
        elif op == "lab":
            out = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
            out = cv2.cvtColor(out, cv2.COLOR_LAB2RGB)
        elif op == "ycrcb":
            out = cv2.cvtColor(rgb, cv2.COLOR_RGB2YCrCb)
            out = cv2.cvtColor(out, cv2.COLOR_YCrCb2RGB)
        elif op == "brightness":
            out = np.clip(rgb.astype(float) + float(p.get("value", 20)), 0, 255)
        elif op == "contrast":
            alpha = float(p.get("value", 1.3))
            out = np.clip((rgb.astype(float) - 127.5) * alpha + 127.5, 0, 255)
        elif op == "gamma":
            gamma = max(0.05, float(p.get("value", 1.4)))
            lut = np.array([((i / 255.0) ** (1.0 / gamma)) * 255 for i in range(256)]).astype("uint8")
            out = cv2.LUT(rgb, lut)
        elif op == "negative":
            out = 255 - rgb
        elif op == "hist_eq":
            yuv = cv2.cvtColor(rgb, cv2.COLOR_RGB2YCrCb)
            yuv[:,:,0] = cv2.equalizeHist(yuv[:,:,0])
            out = cv2.cvtColor(yuv, cv2.COLOR_YCrCb2RGB)
        elif op == "hist_match":
            reference_data = payload.get("referenceImage")
            if not reference_data:
                raise ValueError("Please upload a reference image before applying histogram matching.")
            reference_rgb = decode_image(reference_data)
            out = histogram_match_luminance(rgb, reference_rgb)
        elif op == "clahe":
            yuv = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
            yuv[:,:,0] = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8)).apply(yuv[:,:,0])
            out = cv2.cvtColor(yuv, cv2.COLOR_LAB2RGB)
        elif op == "blur":
            k = int(p.get("value", 5)); k = max(1, min(31, k)); k += (k % 2 == 0)
            out = cv2.GaussianBlur(rgb, (k,k), 0)
        elif op == "median":
            k = int(p.get("value", 5)); k = max(3, min(31, k)); k += (k % 2 == 0)
            out = cv2.medianBlur(rgb, k)
        elif op == "gaussian_noise":
            sigma = float(p.get("value", 18))
            noise = np.random.normal(0, sigma, rgb.shape)
            out = np.clip(rgb.astype(float) + noise, 0, 255)
        elif op == "sampling":
            factor = max(1, min(16, int(p.get("value", 4))))
            small = cv2.resize(rgb, (max(1,rgb.shape[1]//factor), max(1,rgb.shape[0]//factor)), interpolation=cv2.INTER_NEAREST)
            out = cv2.resize(small, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_NEAREST)
        elif op == "quantize":
            levels = max(2, min(32, int(p.get("value", 8))))
            step = 256 // levels
            out = (rgb // step) * step
        elif op == "binary":
            threshold = int(p.get("value", 127))
            _, b = cv2.threshold(gray, threshold, 255, cv2.THRESH_BINARY)
            out = cv2.cvtColor(b, cv2.COLOR_GRAY2RGB)
        elif op == "rotate":
            angle = float(p.get("value", 90))
            pil = Image.fromarray(rgb).rotate(-angle, expand=True)
            out = np.array(pil)
        elif op == "flip_h":
            out = cv2.flip(rgb, 1)
        elif op == "flip_v":
            out = cv2.flip(rgb, 0)
        elif op == "resize":
            w = max(1, min(3000, int(p.get("width", rgb.shape[1]))))
            h = max(1, min(3000, int(p.get("height", rgb.shape[0]))))
            out = cv2.resize(rgb, (w,h), interpolation=cv2.INTER_CUBIC)
        elif op == "crop":
            x = max(0, int(p.get("x", 0))); y = max(0, int(p.get("y", 0)))
            w = max(1, int(p.get("width", rgb.shape[1]//2))); h = max(1, int(p.get("height", rgb.shape[0]//2)))
            out = rgb[y:min(y+h,rgb.shape[0]), x:min(x+w,rgb.shape[1])]
            if out.size == 0: out = rgb
        elif op == "edge":
            e = cv2.Canny(gray, 80, 160)
            out = cv2.cvtColor(e, cv2.COLOR_GRAY2RGB)
        elif op == "mean_filter":
            k = max(1, min(31, int(p.get("value", 5)))); k += (k % 2 == 0)
            out = cv2.blur(rgb, (k, k))
        elif op == "bilateral":
            d = max(1, min(15, int(p.get("value", 7))))
            out = cv2.bilateralFilter(rgb, d, 75, 75)
        elif op == "sobel":
            sx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
            sy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
            mag = cv2.magnitude(sx, sy)
            out = cv2.cvtColor(cv2.convertScaleAbs(mag), cv2.COLOR_GRAY2RGB)
        elif op == "prewitt":
            kx = np.array([[-1,0,1],[-1,0,1],[-1,0,1]], np.float32)
            ky = np.array([[1,1,1],[0,0,0],[-1,-1,-1]], np.float32)
            gx = cv2.filter2D(gray, cv2.CV_32F, kx)
            gy = cv2.filter2D(gray, cv2.CV_32F, ky)
            out = cv2.cvtColor(cv2.convertScaleAbs(cv2.magnitude(gx,gy)), cv2.COLOR_GRAY2RGB)
        elif op == "roberts":
            kx = np.array([[1,0],[0,-1]], np.float32)
            ky = np.array([[0,1],[-1,0]], np.float32)
            gx = cv2.filter2D(gray, cv2.CV_32F, kx)
            gy = cv2.filter2D(gray, cv2.CV_32F, ky)
            out = cv2.cvtColor(cv2.convertScaleAbs(cv2.magnitude(gx,gy)), cv2.COLOR_GRAY2RGB)
        elif op == "adaptive_thresh":
            block = max(3, min(51, int(p.get("value", 11)))); block += (block % 2 == 0)
            b = cv2.adaptiveThreshold(gray,255,cv2.ADAPTIVE_THRESH_GAUSSIAN_C,cv2.THRESH_BINARY,block,2)
            out = cv2.cvtColor(b, cv2.COLOR_GRAY2RGB)
        elif op == "otsu":
            _, b = cv2.threshold(gray,0,255,cv2.THRESH_BINARY+cv2.THRESH_OTSU)
            out = cv2.cvtColor(b, cv2.COLOR_GRAY2RGB)
        elif op == "kmeans":
            k = max(2, min(8, int(p.get("value", 4))))
            pixels = rgb.reshape((-1,3)).astype(np.float32)
            criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 15, 1.0)
            _, labels, centers = cv2.kmeans(pixels, k, None, criteria, 2, cv2.KMEANS_PP_CENTERS)
            out = centers.astype(np.uint8)[labels.flatten()].reshape(rgb.shape)
        elif op == "erode":
            kernel = np.ones((3,3), np.uint8)
            out = cv2.erode(rgb, kernel, iterations=max(1,min(8,int(p.get("value",1)))))
        elif op == "dilate":
            kernel = np.ones((3,3), np.uint8)
            out = cv2.dilate(rgb, kernel, iterations=max(1,min(8,int(p.get("value",1)))))
        elif op == "opening":
            out = cv2.morphologyEx(rgb, cv2.MORPH_OPEN, np.ones((3,3),np.uint8))
        elif op == "closing":
            out = cv2.morphologyEx(rgb, cv2.MORPH_CLOSE, np.ones((3,3),np.uint8))
        elif op == "skeleton":
            binary = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
            skel = np.zeros(binary.shape, np.uint8)
            element = cv2.getStructuringElement(cv2.MORPH_CROSS, (3,3))
            work = binary.copy()
            for _ in range(100):
                eroded = cv2.erode(work, element)
                opened = cv2.dilate(eroded, element)
                skel = cv2.bitwise_or(skel, cv2.subtract(work, opened))
                work = eroded
                if cv2.countNonZero(work) == 0: break
            out = cv2.cvtColor(skel, cv2.COLOR_GRAY2RGB)
        elif op in ("fft_low", "fft_high"):
            f = np.fft.fftshift(np.fft.fft2(gray))
            rows, cols = gray.shape
            crow, ccol = rows//2, cols//2
            radius = max(3, int(min(rows,cols) * float(p.get("value", 0.12))))
            yy, xx = np.ogrid[:rows,:cols]
            mask = ((yy-crow)**2 + (xx-ccol)**2) <= radius**2
            if op == "fft_high": mask = ~mask
            filtered = f * mask
            restored = np.abs(np.fft.ifft2(np.fft.ifftshift(filtered)))
            out = cv2.cvtColor(cv2.normalize(restored,None,0,255,cv2.NORM_MINMAX).astype(np.uint8), cv2.COLOR_GRAY2RGB)
        elif op == "jpeg":
            quality = max(10, min(95, int(p.get("value", 35))))
            ok, encoded = cv2.imencode(".jpg", cv2.cvtColor(rgb,cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY,quality])
            out = cv2.cvtColor(cv2.imdecode(encoded,cv2.IMREAD_COLOR),cv2.COLOR_BGR2RGB)
        elif op == "harris":
            corners = cv2.cornerHarris(np.float32(gray),2,3,0.04)
            vis = rgb.copy()
            vis[corners > 0.01 * corners.max()] = [255,70,80]
            out = vis
        elif op == "orb":
            detector = cv2.ORB_create(nfeatures=500)
            keypoints, _ = detector.detectAndCompute(gray,None)
            out = cv2.drawKeypoints(rgb,keypoints,None,color=(80,255,120),flags=0)
        elif op == "contours":
            _, binary = cv2.threshold(gray,0,255,cv2.THRESH_BINARY+cv2.THRESH_OTSU)
            contours, _ = cv2.findContours(binary,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
            out = rgb.copy()
            cv2.drawContours(out,contours,-1,(255,80,90),2)
        elif op == "interpolate":
            method = p.get("method","nearest")
            interp = cv2.INTER_NEAREST if method=="nearest" else cv2.INTER_LINEAR
            scale = max(1.1,min(4,float(p.get("value",2))))
            out = cv2.resize(rgb,None,fx=scale,fy=scale,interpolation=interp)
        elif op == "connectivity":
            threshold = int(p.get("value",127))
            _, binary = cv2.threshold(gray,threshold,255,cv2.THRESH_BINARY)
            count, labels, stats_cc, centroids = cv2.connectedComponentsWithStats(binary,8)
            out = cv2.cvtColor(binary,cv2.COLOR_GRAY2RGB)
            for idx in range(1,count):
                x,y,w,h,area = stats_cc[idx]
                if area > 3:
                    cv2.rectangle(out,(x,y),(x+w,y+h),(255,80,80),1)
        else:
            out = rgb

        stats, hist, channel_histograms = calculate_image_insights(out)
        stats["variance"] = round(float(stats["std"] ** 2), 2)
        return jsonify({
            "image": encode_image(out),
            "stats": stats,
            "histogram": hist,
            "channel_histograms": channel_histograms,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 400

if __name__ == "__main__":
    # Local development only. Production uses Gunicorn (see render.yaml).
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="0.0.0.0", port=port, debug=debug)

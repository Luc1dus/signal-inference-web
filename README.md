# Signal Inference

Source for the public website at [signal-inference.com](https://signal-inference.com), a vendor-neutral AI integration studio in Beroun, Czechia. The page is bilingual (English and Czech).

## Build

Python 3 is enough.

```bash
python3 -I v2/tools/build.py check                 # Czech line-break check
python3 -I v2/tools/build.py preview out           # writes a static site into out/
python3 -I v2/tools/build.py artifact out/site.html  # optional: one self-contained HTML file
```

The preview uses a visible `__OPERATOR__` placeholder in the footer and privacy text. Replace it before publishing. Serve the `out/` folder with any static file server, or open `out/index.html` in a browser.

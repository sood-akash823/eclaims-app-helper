# eclaims-app-helper

A lightweight browser app for organizing business claim receipts by claim, extracting bill details, correcting them when needed, and exporting each claim cleanly.

## What it does

- Create multiple claims
- Upload receipt images and PDFs into each claim
- Extract bill date, amount, and category from uploaded files
- Edit extracted values with explicit `Edit`, `Save`, and `Cancel` actions
- Reorder items manually inside each claim
- Sort claim items by date
- Preview images and PDFs beside each claim item list
- Export claim details to Excel in the exact custom order you set
- Export all files in a claim into one merged PDF in the exact custom order you set
- Save claim data locally in the browser so it survives refresh

## Categories

The app currently suggests categories such as:

- Taxi
- Hotel
- Food
- Flight
- Train
- Bus
- Fuel
- Parking
- Office Supplies
- Internet / Phone
- Client Entertainment
- Courier
- Medical
- Miscellaneous

## Tech stack

- Plain HTML, CSS, and JavaScript
- [Tesseract.js](https://github.com/naptha/tesseract.js) for OCR
- [pdf.js](https://mozilla.github.io/pdf.js/) for PDF text extraction
- [pdf-lib](https://pdf-lib.js.org/) for merged PDF export
- [SheetJS](https://sheetjs.com/) for Excel export

## Running locally

This app is frontend-only. You can either:

1. Open `index.html` directly in a browser
2. Serve the folder locally with any static file server

Example with Python:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Notes

- Data is stored in browser `localStorage`
- Large files or many uploads may hit browser storage limits
- OCR and date/amount extraction are best-effort, so manual correction is supported and saved


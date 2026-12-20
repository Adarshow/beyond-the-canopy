export function printHtml(title: string, body: string): void {
  const frame = window.open("", "_blank", "noopener,noreferrer,width=900,height=700");
  if (!frame) return;
  frame.document.write(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${title.replace(/</g, "")}</title>
    <style>
      body { font-family: Georgia, serif; color: #122017; margin: 32px; line-height: 1.5; }
      h1 { font-size: 22px; margin-bottom: 8px; }
      p, li { font-size: 14px; }
      table { border-collapse: collapse; width: 100%; margin-top: 16px; }
      th, td { border: 1px solid #c9d4cc; padding: 6px 8px; text-align: left; font-size: 13px; }
      th { background: #eef5f0; }
    </style>
  </head>
  <body>${body}</body>
</html>`);
  frame.document.close();
  frame.focus();
  frame.print();
}

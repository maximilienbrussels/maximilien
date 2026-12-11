import { WORKSHEET_COPY, WORKSHEET_SPECIES } from "./species-worksheet";
import { SITE_URL, pathFor, type Lang } from "./routes-i18n";

/** Browser-only invocation, lazy PDF libraries, no image proxy or external renderer. */
export async function createSpeciesWorksheet(id: string, title: string, lang: Lang) {
  const species = WORKSHEET_SPECIES[id];
  if (!species) throw new Error("Unknown worksheet species");
  const [{ jsPDF }, { default: QRCode }] = await Promise.all([import("jspdf"), import("qrcode")]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const c = WORKSHEET_COPY[lang];
  doc.setProperties({ title: `${title} — ${c.title}`, author: "Maximilien", subject: c.footer });
  doc.setLanguage(lang);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`${c.title.toUpperCase()} · MAXIMILIEN`, 18, 20);
  doc.setFont("times", "bold");
  doc.setFontSize(26);
  doc.text(title, 18, 36);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`${c.name}: __________________________________    ${c.date}: ______________`, 18, 48);
  let y = 62;
  const block = (heading: string, body: string) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text(heading, 18, y); y += 7;
    doc.setFont("helvetica", "normal"); doc.setFontSize(11);
    const lines: string[] = doc.splitTextToSize(body, 172);
    doc.text(lines, 18, y); y += lines.length * 5 + 9;
  };
  block(c.identity, species.latin);
  block(c.facts, species.fact[lang]);
  block(c.care, c.rule);
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text(c.observe, 18, y); y += 8;
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  for (const [i, question] of c.tasks.entries()) {
    doc.text(`${i + 1}. ${question}`, 18, y);
    doc.line(110, y + 1, 192, y + 1); y += 10;
  }
  doc.text(c.draw, 18, y); y += 4;
  const height = Math.max(28, 238 - y);
  doc.rect(18, y, 174, height);
  y += height + 10;
  doc.text(c.learned, 18, y); doc.line(18, y + 8, 148, y + 8);
  const qr = await QRCode.toDataURL(`${SITE_URL}${pathFor("animals", lang)}`, { margin: 1, width: 200 });
  doc.addImage(qr, "PNG", 166, 248, 25, 25);
  doc.setFontSize(8); doc.text(c.footer, 18, 275); doc.text("maximilien.brussels", 18, 280);
  return doc;
}

export async function downloadSpeciesWorksheet(id: string, title: string, lang: Lang) {
  const pdf = await createSpeciesWorksheet(id, title, lang);
  pdf.save(`maximilien-${id}-${lang}.pdf`);
}

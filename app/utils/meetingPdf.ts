import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PageSizes, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { AgendaEntry, Meeting, MeetingDecision, Proposal } from '~~/shared/types/bill';
import { agendaLines, splitAgendaNumberedText } from '~~/shared/utils/agenda';
import { formatTermLabel } from '~~/shared/utils/term';

// Byte-for-byte parts of TW-Kai.ttf, kept below the Cloudflare Pages per-asset limit.
// Reassembled SHA-256: 9b502e5197d52a946552bef100b9a3d601befcf896fb2b64f28f862314bea337
// Used under OFL-1.1, which needs public/fonts/OFL.txt served next to the parts; the embedded
// subset in each PDF needs no notice of its own.
const PDF_FONT_PARTS = ['/fonts/TW-Kai-1.bin', '/fonts/TW-Kai-2.bin'];
const PAGE_MARGIN = 48;
const TITLE_SIZE = 16;
const HEADING_SIZE = 14;
const BODY_SIZE = 12;
const LINE_HEIGHT_RATIO = 1.5;
const CASE_GAP = BODY_SIZE * 1.25;

function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  firstLineWidth: number,
  continuationWidth = firstLineWidth,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    let width = 0;
    for (const char of paragraph) {
      const charWidth = font.widthOfTextAtSize(char, size);
      if (line && width + charWidth > (lines.length ? continuationWidth : firstLineWidth)) {
        lines.push(line);
        line = '';
        width = 0;
      }
      line += char;
      width += charWidth;
    }
    lines.push(line);
  }
  return lines;
}

async function loadFontBytes() {
  const parts = await Promise.all(
    PDF_FONT_PARTS.map(async (path) => {
      const response = await fetch(path);
      if (!response.ok) throw new Error('無法載入 PDF 字型');
      return new Uint8Array(await response.arrayBuffer());
    }),
  );
  const fontBytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    fontBytes.set(part, offset);
    offset += part.length;
  }
  return fontBytes;
}

// Lays out A4 pages top to bottom, titled with the meeting and a page-number footer.
async function createMeetingPdfWriter(meeting: Meeting, documentLabel: string) {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  // Embed only the glyphs the document uses; the full font would make every PDF about 19 MB.
  const font = await document.embedFont(await loadFontBytes(), { subset: true });
  document.setTitle(`${meeting.title} ${documentLabel}`);
  document.setLanguage('zh-TW');

  const [pageWidth, pageHeight] = PageSizes.A4;
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const pages: PDFPage[] = [];
  let page: PDFPage;
  let y = 0;

  function addPage() {
    page = document.addPage(PageSizes.A4);
    pages.push(page);
    y = pageHeight - PAGE_MARGIN;
  }

  function ensureSpace(height: number) {
    if (y - height < PAGE_MARGIN + 16) addPage();
  }

  function drawText(
    text: string,
    options: {
      size?: number;
      indent?: number;
      hangingIndent?: number;
      gap?: number;
      center?: boolean;
    } = {},
  ) {
    const size = options.size ?? BODY_SIZE;
    const indent = options.indent ?? 0;
    const hangingIndent = options.hangingIndent ?? 0;
    const lineHeight = size * LINE_HEIGHT_RATIO;
    const lines = wrapText(
      text,
      font,
      size,
      contentWidth - indent,
      contentWidth - indent - hangingIndent,
    );
    for (const [index, line] of lines.entries()) {
      ensureSpace(lineHeight);
      if (line) {
        page.drawText(line, {
          x: options.center
            ? (pageWidth - font.widthOfTextAtSize(line, size)) / 2
            : PAGE_MARGIN + indent + (index ? hangingIndent : 0),
          y,
          size,
          font,
          color: rgb(0.08, 0.08, 0.08),
        });
      }
      y -= lineHeight;
    }
    y -= options.gap ?? 0;
  }

  // Section headings such as「壹、報告事項」, with wrapped lines aligned after the number.
  function drawHeading(text: string, suffix = '') {
    ensureSpace(50);
    y -= 5;
    const { prefix } = splitAgendaNumberedText(text);
    drawText(`${text}${suffix}`, {
      size: HEADING_SIZE,
      hangingIndent: font.widthOfTextAtSize(prefix, HEADING_SIZE),
      gap: 5,
    });
  }

  function save() {
    pages.forEach((currentPage, index) => {
      const footer = `${index + 1} / ${pages.length}`;
      currentPage.drawText(footer, {
        x: (pageWidth - font.widthOfTextAtSize(footer, 9)) / 2,
        y: 25,
        size: 9,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
    });
    return document.save();
  }

  addPage();
  drawText(`${meeting.title} ${documentLabel}`, { size: TITLE_SIZE, gap: 5, center: true });
  drawText(`${formatTermLabel(meeting.session)}　${meeting.meetingTypeName}`, {
    size: HEADING_SIZE,
    gap: 13,
    center: true,
  });

  return { font, ensureSpace, drawText, drawHeading, save };
}

export async function createMeetingAgendaPdf(
  meeting: Meeting,
  entries: AgendaEntry[],
  proposals: Proposal[],
): Promise<Uint8Array> {
  const pdf = await createMeetingPdfWriter(meeting, '議程');
  const lines = agendaLines(entries, proposals);
  for (const [index, line] of lines.entries()) {
    if (line.entry.kind === 'heading') {
      pdf.drawHeading(line.text);
    } else {
      pdf.ensureSpace(BODY_SIZE * LINE_HEIGHT_RATIO);
      const { prefix } = splitAgendaNumberedText(line.text);
      pdf.drawText(line.text, {
        indent: 12,
        hangingIndent: pdf.font.widthOfTextAtSize(prefix, BODY_SIZE),
        gap: lines[index + 1]?.entry.kind === 'heading' ? 0 : 4,
      });
    }
  }
  return pdf.save();
}

export async function createMeetingMinutesPdf(
  meeting: Meeting,
  entries: AgendaEntry[],
  proposals: Proposal[],
  decisions: MeetingDecision[],
  closingTime: string,
): Promise<Uint8Array> {
  const pdf = await createMeetingPdfWriter(meeting, '會議記錄');
  const proposalDecisions = new Map(
    decisions
      .filter((item) => item.proposalId !== undefined)
      .map((item) => [item.proposalId!, item]),
  );
  const textDecisions = new Map(
    decisions
      .filter((item) => item.decisionKey !== undefined)
      .map((item) => [item.decisionKey!, item]),
  );
  function drawLabeled(label: string, text: string, prefix: string, gap = 0) {
    pdf.drawText(`${label}${text}`, {
      indent: 12 + pdf.font.widthOfTextAtSize(prefix, BODY_SIZE),
      hangingIndent: pdf.font.widthOfTextAtSize(label, BODY_SIZE),
      gap,
    });
  }
  // A discussion is printed only when one was recorded; the decision line always appears.
  function drawDecision(item: MeetingDecision | undefined, prefix: string) {
    if (item?.discussion) drawLabeled('討論：', item.discussion, prefix);
    drawLabeled('決議：', item?.decision ?? '', prefix, CASE_GAP);
  }
  for (const line of agendaLines(entries, proposals)) {
    if (line.entry.kind === 'heading') {
      const closingLabel =
        line.entry.content.endsWith('、散會') && closingTime
          ? `（${closingTime.slice(0, 2)}時${closingTime.slice(3, 5)}分）`
          : '';
      pdf.drawHeading(line.text, closingLabel);
    } else if (line.entry.kind === 'proposal') {
      pdf.ensureSpace(52);
      const { prefix, content } = splitAgendaNumberedText(line.text);
      const subjectLabel = `${prefix}案由：`;
      const subject = `${subjectLabel}${content}`;
      pdf.drawText(subject, {
        indent: 12,
        hangingIndent: pdf.font.widthOfTextAtSize(subjectLabel, BODY_SIZE),
      });
      drawDecision(proposalDecisions.get(line.entry.proposalId!), prefix);
    } else {
      pdf.ensureSpace(52);
      const { prefix } = splitAgendaNumberedText(line.text);
      pdf.drawText(line.text, {
        indent: 12,
        hangingIndent: pdf.font.widthOfTextAtSize(prefix, BODY_SIZE),
      });
      drawDecision(textDecisions.get(line.entry.decisionKey ?? ''), prefix);
    }
  }
  return pdf.save();
}

export function downloadPdfFile(bytes: Uint8Array, fileName: string) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName.replace(/[\\/:*?"<>|]/g, '_')}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

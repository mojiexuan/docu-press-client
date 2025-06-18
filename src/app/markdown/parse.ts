import DocuPress from "markdown-it-docu-press";
import { CellType } from "../../types/global";

const docuPress = DocuPress.getInstance();

type MarkerPair = {
  start: string;
  end: string;
};

const MARKER_PAIRS: MarkerPair[] = [
  { start: "@apiStart", end: "@apiEnd" },
  { start: "```", end: "```" },
  { start: "@chartStart", end: "@chartEnd" },
  { start: ":::", end: ":::" },
  { start: "$$", end: "$$" },
  { start: "@startuml", end: "@enduml" }
];

/**
 * 解析整个markdown文档
 * @param text 
 * @returns 
 */
async function parseMarkdown(text: string): Promise<CellType[]> {
  const cellList: CellType[] = [];
  let currentArea: string[] = [];
  let isInArea = false;

  const processAreaContent = async () => {
    const md = currentArea.join("\n");
    try {
      const html = await docuPress.parseMd(md, false);
      cellList.push({
        md,
        html
      });
    } catch {
      cellList.push({
        md,
        html: md
      });
    }
    currentArea = [];
    isInArea = false;
  };

  const processSingleLine = async (line: string) => {
    try {
      const html = await docuPress.parseMd(line, false);
      cellList.push({
        md: line,
        html
      });
    } catch {
      cellList.push({
        md: line,
        html: line
      });
    }
  };

  for (const line of text.split("\n")) {
    const trimmedLine = line.trim();

    if (isInArea) {
      currentArea.push(line);
      
      // 检查是否是区域结束标记
      const endMarker = MARKER_PAIRS.find(pair => 
        currentArea[0]?.trim().startsWith(pair.start)
      )?.end;

      if (endMarker && trimmedLine.startsWith(endMarker)) {
        await processAreaContent();
      }
      continue;
    }

    // 检查是否是区域开始标记
    const matchedPair = MARKER_PAIRS.find(pair => trimmedLine.startsWith(pair.start));
    if (matchedPair) {
      isInArea = true;
      currentArea.push(trimmedLine);
      continue;
    }

    // 处理普通行
    if (trimmedLine) {
      await processSingleLine(trimmedLine);
    }
  }

  return cellList;
}

/**
 * 解析单元格
 */
async function parseCell(cell:string){
  try{
    return await docuPress.parseMd(cell, false);
  }catch{
    return cell;
  }
}

export { parseMarkdown,parseCell };

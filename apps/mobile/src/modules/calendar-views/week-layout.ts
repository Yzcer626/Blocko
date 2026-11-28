export const TIMELINE_PAD_TOP = 10;

/**
 * 计算日程卡片的名称与时间排版：
 * 规则：
 * 1. 日程名称显示的优先级大于日程时间。
 *    如果不显示时间，剩余空间足够让本不能完整显示的日程名称完整显示，则显示名称不显示时间。
 * 2. 如果显示完名称后还有剩余空间，则在卡片最下方显示时间（可多行，空间不足时末尾写省略号）。
 * 3. 极短卡片如果连时间都不显示也无法完整显示名称，则名称占据全部空间并在最后一行写省略号，不显示时间。
 */
export function prioritizeTitleCardLayout(
  title: string,
  timeStr: string,
  cardWidthPx: number,
  cardHeightPx: number
): {
  showTime: boolean;
  maxTitleLines: number;
  timeHtml: string;
} {
  // 单字符平均宽度预估（基于 8.5px 字体，汉字约 8.5px，英文/数字约 4.8px）
  const paddingX = 6;
  const contentWidth = Math.max(20, cardWidthPx - paddingX);

  const getStrWidth = (str: string, charPx: number) => {
    let w = 0;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      w += code > 255 || code === 0 ? charPx : charPx * 0.58;
    }
    return w;
  };

  const titleWidth = getStrWidth(title, 8.5);
  const neededTitleLines = Math.max(1, Math.ceil(titleWidth / contentWidth));

  const titleLineHeight = 11.5;
  const cardPadY = 4;
  const gapY = 3;

  const totalUsableHeight = Math.max(0, cardHeightPx - cardPadY);
  const maxLinesTotal = Math.max(1, Math.floor(totalUsableHeight / titleLineHeight));

  // 情况 A: 空间极为有限（例如总高度连 28px 都不到），时间直接不显示，留全部空间给标题
  if (totalUsableHeight < 24) {
    return {
      showTime: false,
      maxTitleLines: Math.max(1, Math.floor(totalUsableHeight / titleLineHeight)),
      timeHtml: ''
    };
  }

  // 规则：“若起始时间后有空间写连字符-则写”
  // 时刻宽度估算 (7.5px 字体)：
  // "HH:mm" (5字符) 约 24px
  // "HH:mm -" (7字符含空格) 约 32px
  // "HH:mm - ..." (11字符含空格) 约 46px
  // "HH:mm - HH:mm" (13字符) 约 58px
  const [sPart, ePart] = timeStr.split(' - ');
  const singleTimeWidth = 24;
  const timeWithHyphenWidth = 32;
  const timeWithHyphenDotsWidth = 46;
  const fullRangeWidth = 58;

  let timeHtml = '';

  const canFitFullSingleLine = contentWidth >= fullRangeWidth;
  const canFitSingleTime = contentWidth >= singleTimeWidth;

  // 计算时间显示所需的最小高度 (单行需 10px，双行需 20px)
  const neededTimeHeight = canFitFullSingleLine ? 10 : canFitSingleTime ? 20 : 10;

  // 检查如果预留时间高度后，标题剩下可用高度
  const titleHeightWithTime = totalUsableHeight - (neededTimeHeight + gapY);
  const titleLinesWithTime = Math.max(0, Math.floor(titleHeightWithTime / titleLineHeight));

  // 如果带上时间后，标题的可用行数不足以完整显示标题（titleLinesWithTime < neededTitleLines）
  // 但如果不带时间，标题完全能够完整展示（maxLinesTotal >= neededTitleLines）
  // 则按用户要求：“如果不显示时间空间足够让本不能完整显示的日程名称完整显示，则显示名称不显示时间”
  if (titleLinesWithTime < neededTitleLines && maxLinesTotal >= neededTitleLines) {
    return {
      showTime: false,
      maxTitleLines: maxLinesTotal,
      timeHtml: ''
    };
  }

  // 如果总高度连容纳标题 1 行 + 时间所需高度都不够（titleLinesWithTime < 1）
  if (titleLinesWithTime < 1) {
    return {
      showTime: false,
      maxTitleLines: maxLinesTotal,
      timeHtml: ''
    };
  }

  // 标题优先：如果标题完整展示需要的行数 neededTitleLines <= titleLinesWithTime
  if (neededTitleLines <= titleLinesWithTime) {
    // 剩余给时间的空间
    // 标题占用 neededTitleLines 行，剩余高度全给时间；如果高度很大，标题也可以用更多行
    const remainingHeightForTime = totalUsableHeight - (neededTitleLines * titleLineHeight + gapY);

    if (remainingHeightForTime >= neededTimeHeight) {
      if (canFitFullSingleLine) {
        // 单行完整显示: "17:02 - 21:32"
        timeHtml = `<div class="m-time-token">${timeStr}</div>`;
      } else if (canFitSingleTime && remainingHeightForTime >= 20) {
        // 双行展示：第一行起始时间（若有空间写连字符-则写），第二行结束时间
        // “若起始时间后有空间写连字符-则写”
        const sLine = contentWidth >= timeWithHyphenWidth ? `${sPart} -` : sPart;
        timeHtml = `<div class="m-time-token">${sLine}</div><div class="m-time-token">${ePart || ''}</div>`;
      } else if (canFitSingleTime && remainingHeightForTime < 20) {
        // 只能放下 1 行高度：
        // “若起始时间后有空间写连字符-则写”
        if (contentWidth >= timeWithHyphenDotsWidth) {
          timeHtml = `<div class="m-time-token">${sPart} - ...</div>`;
        } else if (contentWidth >= timeWithHyphenWidth) {
          timeHtml = `<div class="m-time-token">${sPart} -</div>`;
        } else {
          timeHtml = `<div class="m-time-token">${sPart}</div>`;
        }
      } else {
        // 宽度连单个时刻（如 17:02）都无法完整显示在一行，按要求：“要么在一行全部显示，要么就全部换为省略号”
        timeHtml = `<div class="m-time-token">...</div>`;
      }

      // 允许名称利用时间上方所有的剩余空间！
      const maxTitleLines = Math.max(
        neededTitleLines,
        Math.floor((totalUsableHeight - neededTimeHeight - gapY) / titleLineHeight)
      );
      return {
        showTime: true,
        maxTitleLines,
        timeHtml
      };
    }
  }

  // 还有一种情况：卡片很大，即使不放时间标题也放不完（例如超长长标题）；或者卡片高度有限，两者都放不全
  // 用户的规则：“日程名称显示的优先级大于日程时间”
  return {
    showTime: false,
    maxTitleLines: maxLinesTotal,
    timeHtml: ''
  };
}

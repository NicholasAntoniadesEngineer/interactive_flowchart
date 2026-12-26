export const boardFlag = (board, property) => getComputedStyle(board).getPropertyValue(property).trim();

export const isDisplayed = (element) => element.getClientRects().length > 0;

export const TODAY_LEAD_SHARE = 0.25;

export const openingDay = ({ today, schedule }) =>
  today >= schedule.projectStart && today < schedule.projectEnd ? today : schedule.projectStart;

export const leadScrollLeft = ({ x, visibleWidth, share = TODAY_LEAD_SHARE }) =>
  Math.max(0, x - visibleWidth * share);

export const dayAtShare = ({ scale, scrollLeft, visibleWidth, share }) =>
  scale.start + (scrollLeft + visibleWidth * share) / scale.level.pixelsPerDay;

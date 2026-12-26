export const SHELL_CLASSES = Object.freeze(['phone', 'short', 'tablet', 'wide']);

const PHONE_SHELL_CLASSES = Object.freeze(['phone', 'short']);

export const isPhoneShell = (shellClass) => PHONE_SHELL_CLASSES.includes(shellClass);

export const requireShellClass = (shellClass) => {
  if (!SHELL_CLASSES.includes(shellClass)) throw new RangeError(`Unknown shell class "${shellClass}"`);
  return shellClass;
};

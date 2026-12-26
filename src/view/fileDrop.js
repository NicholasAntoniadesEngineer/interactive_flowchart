const DROP_CLASS = 'is-dropping-files';
const FILES_TYPE = 'Files';

const carriesFiles = (event) => event.dataTransfer?.types.includes(FILES_TYPE) ?? false;

export const installFileDrop = ({ target, actions }) => {
  let depth = 0;
  const body = target.document?.body ?? document.body;

  const setActive = (active) => body.classList.toggle(DROP_CLASS, active);

  const onDragEnter = (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth += 1;
    setActive(true);
  };

  const onDragOver = (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDragLeave = (event) => {
    if (!carriesFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) setActive(false);
  };

  const onDrop = (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth = 0;
    setActive(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0) actions.importFiles(files);
  };

  const listeners = [
    ['dragenter', onDragEnter],
    ['dragover', onDragOver],
    ['dragleave', onDragLeave],
    ['drop', onDrop],
  ];
  for (const [type, listener] of listeners) target.addEventListener(type, listener);

  return () => {
    for (const [type, listener] of listeners) target.removeEventListener(type, listener);
    setActive(false);
  };
};

// data-action 属性の名前と、その操作。引数はボタンの dataset
import { closeDialog } from '../dialogs.js';
import { undoLast } from '../toast.js';
import { backupActions } from './backup.js';
import { editActions } from './edit.js';
import { fr24Actions } from './fr24.js';
import { memoActions } from './memo.js';
import { navigateActions } from './navigate.js';
import { recordActions } from './record.js';

export const ACTIONS = {
  ...navigateActions,
  ...recordActions,
  ...editActions,
  ...memoActions,
  ...fr24Actions,
  ...backupActions,
  closeDialog,
  undo: undoLast,
};

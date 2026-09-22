import type { CanvasBlock } from '@blocko/core';

export interface CanvasCommand {
  type: 'ADD' | 'UPDATE' | 'DELETE' | 'MOVE';
  blockId: string;
  before: CanvasBlock | null;
  after: CanvasBlock | null;
  timestamp: number;
}

export class CanvasHistoryManager {
  private undoStack: CanvasCommand[] = [];
  private redoStack: CanvasCommand[] = [];
  private maxHistory: number = 30;

  constructor(maxHistory: number = 30) {
    this.maxHistory = maxHistory;
  }

  push(command: CanvasCommand): void {
    this.undoStack.push(command);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = []; // clear redo on new action
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): CanvasCommand | null {
    const cmd = this.undoStack.pop();
    if (!cmd) return null;
    this.redoStack.push(cmd);
    return cmd;
  }

  redo(): CanvasCommand | null {
    const cmd = this.redoStack.pop();
    if (!cmd) return null;
    this.undoStack.push(cmd);
    return cmd;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  getUndoCount(): number {
    return this.undoStack.length;
  }

  getRedoCount(): number {
    return this.redoStack.length;
  }
}

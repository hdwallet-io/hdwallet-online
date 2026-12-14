import { Injectable, signal } from '@angular/core';

import { GroupBoxInterface } from '../../../interfaces';
import { groupBox as gBox } from '../../../consts';

@Injectable({
  providedIn: 'root'
})
export class GroupBoxService {

  public groupBox = signal<GroupBoxInterface>(gBox);

  constructor() { }

  get box() {
    return this.groupBox();
  }

  /** Marks one card with a warning or error border; a new object each time so the signal notifies. */
  update(name: string | null, flag: 'warning' | 'error' | null): void {
    const flags = gBox.flags;
    this.groupBox.set({
      ...gBox,
      name,
      flag: flag === 'warning' ? flags.warning : flag === 'error' ? flags.error : gBox.color
    });
  }

  clear(): void {
    this.update(null, null);
  }

  /** The state of one card, for StepCard's border: 'warning', 'error' or null. */
  statusOf(name: string): 'warning' | 'error' | null {
    const box = this.groupBox();
    if (box.name !== name || !box.flag) return null;
    if (box.flag === box.flags.error) return 'error';
    return box.flag === box.flags.warning ? 'warning' : null;
  }
}

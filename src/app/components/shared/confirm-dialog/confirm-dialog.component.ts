import { Component } from '@angular/core';
import { ConfirmService } from 'src/app/services/confirm.service';

/**
 * App-styled confirm dialog. Focus (Cancel first, the safe choice), the focus trap,
 * Escape (answers "no") and focus return to the opener come from appDialog (DialogDirective).
 */
@Component({
  standalone: false,
  selector: 'app-confirm-dialog',
  templateUrl: './confirm-dialog.component.html',
  styleUrls: ['./confirm-dialog.component.css'],
})
export class ConfirmDialogComponent {
  constructor(public confirmService: ConfirmService) {}
}

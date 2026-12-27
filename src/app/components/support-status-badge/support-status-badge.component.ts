import { Component, Input } from '@angular/core';
import { SupportStatus } from '../../services/support.service';

/** Open / Closed badge of a support request. */
@Component({
  selector: 'app-support-status-badge',
  standalone: true,
  template: `<span class="ui-badge" [class.ui-badge--success]="status === 'open'" [class.ui-badge--neutral]="status === 'closed'"
                   data-testid="support-status">{{ status === 'open' ? 'Open' : 'Closed' }}</span>`,
  styles: [':host { display: inline-flex; flex-shrink: 0; }'],
})
export class SupportStatusBadgeComponent {
  @Input({ required: true }) status!: SupportStatus;
}

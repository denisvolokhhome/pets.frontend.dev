import { Component, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PhoneQrDialogComponent } from '../phone-qr-dialog/phone-qr-dialog.component';

/**
 * Top-bar phone button (hidden ≤768px): opens a QR code that signs the phone in as this
 * user on the current page. The code lifecycle lives in <app-phone-qr-dialog>.
 */
@Component({
  selector: 'app-mobile-switch',
  standalone: true,
  imports: [CommonModule, PhoneQrDialogComponent],
  template: `
    <button #trigger type="button" class="header-icon-btn ms-trigger" title="Open on your phone" aria-label="Open on your phone"
            aria-haspopup="dialog" [attr.aria-expanded]="open" (click)="openPopup()">
      <i class="bi bi-phone" aria-hidden="true"></i>
    </button>
    <app-phone-qr-dialog *ngIf="open" [targetPath]="targetPath" (closed)="close()"></app-phone-qr-dialog>
  `,
  styles: [`
    :host { display: inline-flex; }
    /* Shared header-icon-btn owns the circular target. */
    .ms-trigger { font-size: 1.2rem; }
    /* Desktop only: on a phone you're already on the phone */
    @media (max-width: 768px) { :host { display: none; } }
  `],
})
export class MobileSwitchComponent {
  @ViewChild('trigger') trigger?: ElementRef<HTMLButtonElement>;

  open = false;
  targetPath = '/dashboard';

  constructor(private router: Router) {}

  openPopup(): void {
    this.targetPath = this.router.url || '/dashboard';
    this.open = true;
  }

  close(): void {
    this.open = false;
    setTimeout(() => this.trigger?.nativeElement.focus());
  }
}

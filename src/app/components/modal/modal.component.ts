import { ModalService } from './../../services/modal.service';
import { Component, Input, OnInit, OnDestroy, HostListener, ElementRef, HostBinding } from '@angular/core';
import { Subscription } from 'rxjs';
import { focusablesIn } from '../../utils/modal-focus-trap';
import { ConfirmService } from '../../services/confirm.service';

@Component({
  standalone: false,
  selector: '[app-modal]',
  templateUrl: './modal.component.html',
  styleUrls: ['./modal.component.css'],
})
export class ModalComponent implements OnInit, OnDestroy {
  @Input() title: string;
  @Input() modalSize: string;
  @Input() pet_id: string;
  @Input() modalId: string = 'default';
  @Input() hideHeader: boolean = false;
  /** Opt-in: on phones, drop the outer gutters so a long form gets the full width (8px side gutter). */
  @HostBinding('class.modal--compact-mobile') @Input() compactMobile = false;

  @HostBinding('class.visible') isVisible = false;

  private previousActiveElement: HTMLElement | null = null;
  private subscription: Subscription;

  constructor(
    public ModalService: ModalService,
    private elementRef: ElementRef,
    private confirmService: ConfirmService
  ) {}

  ngOnInit(): void {
    // Subscribe to modal visibility changes
    this.subscription = this.ModalService.getModalState(this.modalId).subscribe(isVisible => {
      this.isVisible = isVisible;
      
      if (isVisible) {
        // Store the element that had focus before modal opened
        this.previousActiveElement = document.activeElement as HTMLElement;
        
        // Move focus in once the modal is rendered; trapTabInModal keeps it there
        setTimeout(() => focusablesIn(this.elementRef.nativeElement)[0]?.focus(), 100);
      } else {
        // Restore focus to the element that opened the modal
        if (this.previousActiveElement && typeof this.previousActiveElement.focus === 'function') {
          this.previousActiveElement.focus();
        }
      }
    });
  }

  ngOnDestroy(): void {
    // Return focus to the element that opened the modal
    if (this.previousActiveElement && typeof this.previousActiveElement.focus === 'function') {
      this.previousActiveElement.focus();
    }
    
    // Clean up subscription
    if (this.subscription) {
      this.subscription.unsubscribe();
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  handleEscapeKey(event: KeyboardEvent): void {
    // A confirm dialog on top owns Escape: it closes itself, not this modal.
    if (this.confirmService.isOpen) return;
    if (this.isVisible) {
      event.preventDefault();
      this.closeModal();
    }
  }

  @HostListener('click', ['$event'])
  handleBackdropClick(event: MouseEvent): void {
    // Close modal if clicking on the backdrop (the host element)
    if (this.isVisible && event.target === this.elementRef.nativeElement) {
      this.closeModal();
    }
  }

  closeModal(): void {
    this.ModalService.close(this.modalId);
  }
}

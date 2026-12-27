import { Component, Input, OnInit, OnDestroy, ChangeDetectorRef, Output, EventEmitter, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { Textarea } from 'primeng/textarea';
import { CardModule } from 'primeng/card';
import { AvatarModule } from 'primeng/avatar';
import { BadgeModule } from 'primeng/badge';
import { MessageService, ThreadMessage, ThreadResponse } from '../../services/message.service';
import { SupportRequestBrief } from '../../models/support';
import { NotificationService } from '../../services/notification.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { DataService } from '../../services/data.service';
import { ReviewPromptComponent } from '../review-prompt/review-prompt.component';
import { DocumentsCard, parseDocumentsCard, SharedDocumentsCardComponent } from '../shared-documents-card/shared-documents-card.component';
import { Subject, Subscription, takeUntil, interval } from 'rxjs';
import { environment } from 'src/environments/environment';
import { formatPrice } from 'src/app/utils/format-utils';

export interface LocationData {
  __type: 'location';
  name: string;
  address1: string;
  address2?: string;
  city: string;
  state: string;
  zipcode: string;
  country: string;
  latitude?: number;
  longitude?: number;
}

export interface OffspringContext {
  id: string;
  name: string;
  breed_name: string;
  gender: string;
  age: string;
  primary_image_url?: string;
  status: string;
  price?: number;
}

@Component({
  selector: 'app-message-thread',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    Textarea,
    CardModule,
    AvatarModule,
    BadgeModule,
    ReviewPromptComponent,
    SharedDocumentsCardComponent
  ],
  templateUrl: './message-thread.component.html',
  styleUrls: ['./message-thread.component.css']
})
export class MessageThreadComponent implements OnInit, OnDestroy {
  @Input() threadId?: string;
  @Input() offspringContext?: OffspringContext;
  @Input() breederId!: string;
  @Input() breederName: string = 'Breeder';
  @Input() initialMessage?: string;
  /** Id of the "Breedly Support" account; its messages get the support avatar. */
  @Input() supportUserId: string | null = null;
  /** Emits the conversation every time it is loaded, polling included. */
  @Output() threadLoaded = new EventEmitter<ThreadResponse>();
  /** Emits the thread id after a message is sent (lets the conversation list refresh). */
  @Output() messageSent = new EventEmitter<string>();
  readonly formatPrice = formatPrice;
  @ViewChild('composer') composer?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('messageList') messageList?: ElementRef<HTMLElement>;

  messages: ThreadMessage[] = [];
  /** Set in a conversation with Breedly Support. */
  supportRequest?: SupportRequestBrief;
  replyForm: FormGroup;
  isSubmitting = false;
  isLoading = false;
  isSharingLocation = false;
  showShareLocationConfirm = false;
  isSharingDocuments = false;
  showShareDocumentsConfirm = false;
  hasOffspringDocuments = false;
  currentUserId?: string;
  isBreeder = false;
  
  private destroy$ = new Subject<void>();

  constructor(
    private fb: FormBuilder,
    private messageService: MessageService,
    private notificationService: NotificationService,
    private authService: AuthService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef,
    private dataService: DataService
  ) {
    this.replyForm = this.fb.group({
      message: ['', [Validators.required, Validators.maxLength(2000)]]
    });
  }

  ngOnInit(): void {
    this.loadCurrentUser();
    if (this.threadId) {
      this.loadThreadMessages();
      this.markMessagesAsRead();
      this.startPolling();
    } else {
      this.isLoading = false;
    }
    // Pre-fill message from application form response
    if (this.initialMessage) {
      this.replyForm.patchValue({ message: this.initialMessage });
      // Size the composer to the prefilled text once it's rendered
      setTimeout(() => this.composer && this.autoGrow(this.composer.nativeElement));
    }
    // Share Documents is breeder-only (the documents endpoint is too)
    if (this.offspringContext?.id && this.authService.isBreeder) {
      this.checkOffspringDocuments();
    }
    this.cdr.detectChanges();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadCurrentUser(): void {
    const user = this.authService.currentUser;
    if (user) {
      this.currentUserId = user.id;
      this.isBreeder = user.is_breeder;
      return;
    }
    
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const userData = JSON.parse(userStr);
      this.currentUserId = userData.id;
      this.isBreeder = userData.is_breeder || false;
    }
  }

  /** Load the conversation now; an answer still on its way is out of date and ignored. */
  reload(): void {
    this.loadSubscription?.unsubscribe();
    this.loadThreadMessages(true);
  }

  private loadSubscription?: Subscription;

  private loadThreadMessages(silent: boolean = false): void {
    if (!this.threadId) {
      console.log('No thread ID available, skipping message load');
      return;
    }

    // Only show loading spinner on initial load, not during polling
    if (!silent) {
      this.isLoading = true;
    }
    
    this.loadSubscription = this.messageService.getThreadMessages(this.threadId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          // Extract messages array from ThreadResponse
          const newMessages = response.messages;
          
          // Check if there are new messages
          const hasNewMessages = newMessages.length > this.messages.length;
          
          // Opening a thread marks its messages read server-side; new ones may have arrived
          if (!silent || hasNewMessages) {
            this.messageService.notifyUnreadChanged();
          }

          // Only update if messages have changed (prevents unnecessary re-renders)
          if (JSON.stringify(newMessages) !== JSON.stringify(this.messages)) {
            this.messages = newMessages;
            
            // Scroll to bottom if:
            // 1. Initial load (!silent)
            // 2. New messages detected during polling (hasNewMessages)
            if (!silent || hasNewMessages) {
              this.scrollToBottom();
            }
          }
          
          this.supportRequest = response.support_request ?? undefined;
          this.threadLoaded.emit(response);
          this.isLoading = false;
          this.refreshDocumentLinks();
          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('Error loading thread messages:', error);
          if (!silent) {
            this.toastService.error('Failed to load messages', 'Error');
          }
          this.isLoading = false;
        }
      });
  }

  private markMessagesAsRead(): void {
    // Backend automatically marks messages as read when breeder accesses thread
    // No need to manually mark each message
  }

  private startPolling(): void {
    // Poll for new messages every 10 seconds in silent mode (no loading spinner)
    interval(10000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        // Silent refresh - updates messages without showing loading state
        this.loadThreadMessages(true);
      });
  }

  onSubmit(): void {
    if (this.replyForm.invalid || this.isSubmitting) {
      this.replyForm.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;

    const messageData = {
      receiver_id: this.breederId,
      message: this.replyForm.value.message.trim(),
      offspring_id: this.offspringContext?.id,
      thread_id: this.threadId
    };

    this.messageService.sendThreadMessage(messageData)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          // No success toast: the message appearing in the thread is the confirmation
          this.replyForm.reset();
          this.isSubmitting = false;
          
          // If this was the first message, extract and set the thread_id
          const isFirstMessage = !this.threadId && !!response.thread_id;
          if (isFirstMessage) {
            this.threadId = response.thread_id;
            // Start polling now that we have a thread
            this.startPolling();
          }
          
          // Add the new message directly to the array (optimistic update)
          const newMessage: ThreadMessage = {
            id: response.id,
            sender_id: this.currentUserId!,
            is_mine: true,
            sender_name: this.authService.currentUser?.name || 'You',
            sender_is_breeder: this.authService.currentUser?.is_breeder || false,
            message: messageData.message,
            is_read: false,
            created_at: new Date().toISOString()
          };
          
          this.messages.push(newMessage);
          this.cdr.detectChanges();
          this.scrollToBottom();
          if (isFirstMessage || this.supportRequest) {
            // The server may have continued an existing conversation with this person, or
            // reopened a closed support request: load it now instead of waiting for the next poll.
            this.reload();
          }
          if (this.threadId) {
            this.messageSent.emit(this.threadId);
          }
        },
        error: (error) => {
          console.error('Error sending message:', error);
          this.toastService.error(
            error.message || 'Failed to send message',
            'Error'
          );
          this.isSubmitting = false;
        }
      });
  }

  /** Grow the composer with its content (capped by CSS max-height). */
  autoGrow(el: HTMLTextAreaElement): void {
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  onEnterPress(event: KeyboardEvent): void {
    // Submit on Enter, but allow Shift+Enter for new line
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.onSubmit();
    }
  }

  isSentByCurrentUser(message: ThreadMessage): boolean {
    return message.is_mine;
  }

  /** The user (not a support agent) is looking at their closed request. */
  get replyReopensRequest(): boolean {
    return this.supportRequest?.status === 'closed' && !!this.messages[0]?.is_mine;
  }

  /**
   * Get the breeder's profile image URL from messages
   */
  get breederProfileImage(): string | null {
    const breederMsg = this.messages.find(m => m.sender_is_breeder && m.sender_profile_image_url);
    return breederMsg?.sender_profile_image_url
      ? this.getProfileImageUrl(breederMsg.sender_profile_image_url)
      : null;
  }

  formatTimestamp(timestamp: string): string {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
  }

  private scrollToBottom(): void {
    // With flex-col-reverse, scrollTop: 0 is the bottom
    setTimeout(() => {
      // This thread's own list — a global query matched the sidebar's list first.
      const messageContainer = this.messageList?.nativeElement;
      if (messageContainer) {
        messageContainer.scrollTop = 0;
      }
    }, 100);
  }

  getStatusBadgeClass(status: string): string {
    switch (status) {
      case 'Available':
        return 'bg-green-100 text-green-800';
      case 'Reserved':
        return 'bg-yellow-100 text-yellow-800';
      case 'Sold':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  }

  getProfileImageUrl(imagePath: string): string {
    // If the path already includes the full URL, return it
    if (imagePath.startsWith('http')) {
      return imagePath;
    }
    // Otherwise, prepend the API URL from environment
    const apiUrl = environment.API_URL || 'http://localhost:8000';
    return `${apiUrl}${imagePath}`;
  }
  getOffspringImageUrl(imagePath: string): string {
    if (imagePath.startsWith('http')) {
      return imagePath;
    }
    const cleanPath = imagePath.startsWith('/') ? imagePath.slice(1) : imagePath;
    return `${environment.API_HOST}/${cleanPath}`;
  }

  confirmShareLocation(): void {
    this.showShareLocationConfirm = true;
  }

  cancelShareLocation(): void {
    this.showShareLocationConfirm = false;
  }

  confirmShareDocuments(): void {
    this.showShareDocumentsConfirm = true;
  }

  cancelShareDocuments(): void {
    this.showShareDocumentsConfirm = false;
  }

  private checkOffspringDocuments(): void {
    if (!this.offspringContext?.id) return;
    this.dataService.getOffspringDocuments(this.offspringContext.id).subscribe({
      next: (docs) => {
        this.hasOffspringDocuments = docs && docs.length > 0;
        this.cdr.detectChanges();
      },
      error: () => {
        this.hasOffspringDocuments = false;
        this.cdr.detectChanges();
      }
    });
  }

  /** Signed links for documents shared in this thread (null until loaded). */
  documentLinks: Record<number, string> | null = null;
  private documentLinksLoadedAt = 0;
  private documentCardCount = 0;
  private static readonly DOCUMENT_LINKS_MAX_AGE_MS = 10 * 60 * 1000; // links live 15 min

  documentsCard(message: ThreadMessage): DocumentsCard | null {
    return parseDocumentsCard(message.message);
  }

  /** Fetch links when a documents card appears, when a new one arrives, or before they expire. */
  private refreshDocumentLinks(): void {
    if (!this.threadId) return;
    const cards = this.messages.filter(m => parseDocumentsCard(m.message)).length;
    if (cards === 0) return;
    const stale = Date.now() - this.documentLinksLoadedAt > MessageThreadComponent.DOCUMENT_LINKS_MAX_AGE_MS;
    if (this.documentLinks && cards === this.documentCardCount && !stale) return;
    this.documentCardCount = cards;
    this.documentLinksLoadedAt = Date.now();
    this.messageService.getThreadDocuments(this.threadId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (docs) => {
          this.documentLinks = Object.fromEntries(docs.map(d => [d.id, d.url]));
          this.cdr.detectChanges();
        },
        error: () => {
          this.documentLinksLoadedAt = 0; // retry on the next poll
        }
      });
  }

  shareDocuments(): void {
    if (!this.threadId || this.isSharingDocuments) return;
    this.showShareDocumentsConfirm = false;
    this.isSharingDocuments = true;
    this.messageService.shareDocuments(this.threadId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (message) => {
          this.messages.push({
            id: message.id,
            sender_id: this.currentUserId!,
            is_mine: true,
            sender_name: this.authService.currentUser?.name || 'You',
            sender_is_breeder: true,
            message: message.content,
            is_read: false,
            created_at: message.created_at || new Date().toISOString()
          });
          this.toastService.success('Documents shared successfully', 'Shared');
          this.isSharingDocuments = false;
          this.refreshDocumentLinks();
        },
        error: (error) => {
          this.toastService.error(error.message || 'Failed to share documents', 'Error');
          this.isSharingDocuments = false;
        }
      });
  }

  shareLocation(): void {
    if (!this.threadId || this.isSharingLocation) return;
    
    this.showShareLocationConfirm = false;
    this.isSharingLocation = true;
    this.messageService.shareLocation(this.threadId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          this.toastService.success('Location shared', 'Success');
          this.isSharingLocation = false;
          
          const newMessage: ThreadMessage = {
            id: response.id,
            sender_id: this.currentUserId!,
            is_mine: true,
            sender_name: this.authService.currentUser?.name || 'You',
            sender_is_breeder: true,
            message: response.content,
            is_read: false,
            created_at: new Date().toISOString()
          };

          this.messages.push(newMessage);
          this.cdr.detectChanges();
          this.scrollToBottom();
        },
        error: (error) => {
          this.toastService.error(error.message || 'Failed to share location', 'Error');
          this.isSharingLocation = false;
        }
      });
  }

  isLocationMessage(message: ThreadMessage): boolean {
    try {
      const data = JSON.parse(message.message);
      return data.__type === 'location';
    } catch {
      return false;
    }
  }

  parseLocationData(message: ThreadMessage): LocationData | null {
    try {
      const data = JSON.parse(message.message);
      if (data.__type === 'location') return data;
      return null;
    } catch {
      return null;
    }
  }

  getLocationAddress(loc: LocationData): string {
    const parts = [loc.address1];
    if (loc.address2) parts.push(loc.address2);
    parts.push(`${loc.city}, ${loc.state} ${loc.zipcode}`);
    return parts.join(', ');
  }

  getGoogleMapsUrl(loc: LocationData): string {
    const address = this.getLocationAddress(loc);
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  }

  onImageError(event: any): void {
    // Hide the broken image and show the icon placeholder instead
    event.target.style.display = 'none';
  }
}

import { Component, OnInit, ChangeDetectorRef, ViewChild } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageThreadComponent, OffspringContext } from '../message-thread/message-thread.component';
import { MessageService, MessageListItem, ThreadResponse } from '../../services/message.service';
import { NO_SUPPORT_ROLE, SupportRequestBrief, SupportStatus } from '../../models/support';
import { SupportService } from '../../services/support.service';
import { SupportStatusBadgeComponent } from '../support-status-badge/support-status-badge.component';
import { MessageThread } from '../../models/message-thread';
import { groupIntoThreads, isOfficialSupport } from '../../utils/message-threads';
import { formatShortAge } from '../../utils/format-utils';
import { OffspringService } from 'src/app/services/offspring.service';
import { AuthService } from 'src/app/services/auth.service';
import { ToastService } from 'src/app/services/toast.service';

@Component({
  selector: 'app-message-new',
  standalone: true,
  imports: [CommonModule, RouterLink, MessageThreadComponent, SupportStatusBadgeComponent],
  templateUrl: './message-new.component.html',
  styleUrls: ['./message-new.component.css']
})
export class MessageNewComponent implements OnInit {
  breederId: string = '';
  breederName: string = 'Breeder';
  offspringId?: string;
  threadId?: string;
  offspringContext?: OffspringContext;
  isLoading: boolean = true;
  initialMessage?: string;
  
  // Threads sidebar
  threads: MessageThread[] = [];
  isLoadingThreads: boolean = false;

  // Conversation with Breedly Support
  supportRole = NO_SUPPORT_ROLE;
  supportStatuses = new Map<string, SupportStatus>();
  /** Set while the open conversation is a support request. */
  support?: {
    request: SupportRequestBrief;
    /** Seen from the user's side, not from a support agent's. */
    talkingToSupport: boolean;
    requesterName: string;
  };
  isUpdatingSupportStatus = false;
  readonly isOfficialSupport = isOfficialSupport;
  @ViewChild(MessageThreadComponent) private openThread?: MessageThreadComponent;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private location: Location,
    private messageService: MessageService,
    private offspringService: OffspringService,
    private authService: AuthService,
    private toastr: ToastService,
    private cdr: ChangeDetectorRef,
    private supportService: SupportService
  ) {}

  /** Who this conversation is with (shown in the header). */
  get conversationName(): string {
    // Known from the conversation itself, unlike the name in the URL
    if (this.support) return this.support.talkingToSupport ? 'Breedly Support' : this.support.requesterName;
    if (this.breederName && this.breederName !== 'Breeder') return this.breederName;
    return this.currentThread?.participant_name || 'Breeder';
  }

  get conversationPartnerId(): string | undefined {
    return this.breederId || this.currentThread?.participant_id;
  }

  /** Seekers get a link to the breeder's offspring; breeders writing to seekers don't. */
  get canViewPartnerOffspring(): boolean {
    return !this.authService.isBreeder && !!this.conversationPartnerId
      && !this.support && !this.currentThread?.support_request_id;
  }

  private get currentThread(): MessageThread | undefined {
    return this.threadId ? this.threads.find(t => t.thread_id === this.threadId) : undefined;
  }

  /** Bumped whenever the user opens a different conversation; keys the thread view. */
  conversationKey = 0;
  private lastRequested?: string;

  ngOnInit(): void {
    // Load threads first
    this.loadThreads();
    this.supportService.getRole().subscribe(role => {
      this.supportRole = role;
      this.cdr.detectChanges();
    });
    
    // Then load specific thread if provided in query params
    this.route.queryParams.subscribe(params => {
      // Only take it when present: removing it from the URL below re-emits params without it
      if (params['initialMessage']) {
        this.initialMessage = params['initialMessage'];
        // Keep the prefill out of the URL so a refresh can't prefill (and resend) it again
        this.router.navigate([], {
          queryParams: { initialMessage: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }

      // Compare against the previous URL, not current state: state changes after a
      // send / thread lookup, and the initialMessage strip above re-emits the same URL.
      const requested = [params['breederId'], params['threadId'], params['offspringId']].join('|');
      if (requested === this.lastRequested) {
        return;
      }
      // Moved to another conversation by a link while this page was open: it may be new in the list
      if (this.lastRequested !== undefined) this.loadThreads();
      this.lastRequested = requested;
      this.conversationKey++;
      this.support = undefined;

      this.breederId = params['breederId'];
      // Without a name in the URL, never keep the one of the previous conversation
      this.breederName = params['breederName'] || 'Breeder';
      this.offspringId = params['offspringId'];
      this.threadId = params['threadId'];
      this.offspringContext = undefined;

      if (!this.breederId && !this.threadId) {
        // No specific thread selected, just show threads list
        this.isLoading = false;
        this.cdr.detectChanges();
        return;
      }

      if (this.offspringId && !this.threadId) {
        // Every "contact about this puppy" entry point (incl. after the guest login
        // prompt) lands here without a threadId: reuse the existing conversation
        // instead of starting a second one.
        this.resumeOffspringThread();
      } else if (this.offspringId) {
        this.loadOffspringContext();
      } else {
        // No offspring context to load, ready to show form
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  private resumeOffspringThread(): void {
    const key = this.conversationKey;
    this.isLoading = true;
    this.messageService.checkOffspringThread(this.offspringId!).subscribe({
      next: (res) => {
        if (key !== this.conversationKey) return; // user opened another conversation meanwhile
        if (res.has_thread && res.thread_id) {
          this.threadId = res.thread_id;
        }
        this.loadOffspringContext();
      },
      error: () => {
        if (key !== this.conversationKey) return;
        this.loadOffspringContext();
      }
    });
  }

  /**
   * Load all message threads for sidebar
   */
  /** A message was sent from the open thread — show the (possibly new) conversation in the list. */
  onMessageSent(threadId: string): void {
    this.threadId = threadId;
    this.loadThreads();
  }

  /** The open conversation was loaded or polled. */
  onThreadLoaded(thread: ThreadResponse): void {
    const request = thread.support_request;
    // The first message of a support conversation is always the requester's
    const [first] = thread.messages;
    this.support = request ? { request, talkingToSupport: first.is_mine, requesterName: first.sender_name } : undefined;
    if (request) this.supportStatuses.set(request.id, request.status);
  }

  toggleSupportStatus(): void {
    const request = this.support?.request;
    if (!request || this.isUpdatingSupportStatus) return;
    this.isUpdatingSupportStatus = true;
    this.supportService.setStatus(request.id, request.status === 'open' ? 'closed' : 'open').subscribe({
      next: updated => {
        this.isUpdatingSupportStatus = false;
        this.supportStatuses.set(updated.id, updated.status);
        if (this.support?.request.id === updated.id) {
          this.support = { ...this.support, request: updated };
          this.openThread?.reload(); // also drops a poll that still has the old status
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.isUpdatingSupportStatus = false;
        this.toastr.error("The request's status wasn't changed. Please try again.", 'Error');
        this.cdr.detectChanges();
      }
    });
  }

  private loadSupportStatuses(): void {
    this.supportService.getStatuses(this.threads).subscribe(statuses => {
      this.supportStatuses = statuses;
      this.cdr.detectChanges();
    });
  }

  private loadThreads(): void {
    this.isLoadingThreads = true;
    
    this.messageService.getMessages('all', 0, 50, 'newest')
      .subscribe({
        next: (response) => {
          this.groupMessagesIntoThreads(response.messages);
          this.loadSupportStatuses();
          this.isLoadingThreads = false;
          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('Error loading threads:', error);
          this.toastr.error('Failed to load conversations', 'Error');
          this.isLoadingThreads = false;
          this.cdr.detectChanges();
        }
      });
  }

  /**
   * Group messages into conversation threads
   */
  private groupMessagesIntoThreads(messages: MessageListItem[]): void {
    this.threads = groupIntoThreads(messages);

    // Opened via a link (not by clicking the sidebar): take the partner's name from the list
    const open = this.threads.find(t => t.thread_id === this.threadId);
    if (open && this.breederName === 'Breeder') {
      this.breederName = open.participant_name;
    }
  }

  /**
   * Select a thread from the sidebar
   */
  /** Mobile "back": leave the open conversation and show the list again. */
  closeConversation(): void {
    this.router.navigate([], { queryParams: {}, replaceUrl: false });
    this.conversationKey++;
    this.support = undefined;
    this.lastRequested = '||';
    this.breederId = '';
    this.threadId = undefined;
    this.offspringId = undefined;
    this.offspringContext = undefined;
    this.initialMessage = undefined;
    this.cdr.detectChanges();
  }

  selectThread(thread: MessageThread): void {
    this.conversationKey++;
    this.support = undefined;
    // A prefill belongs to the conversation it was opened for, not the next one.
    this.initialMessage = undefined;
    this.breederId = thread.participant_id;
    this.breederName = thread.participant_name;
    this.threadId = thread.thread_id || undefined;
    
    if (thread.offspring_id) {
      this.offspringId = thread.offspring_id;
      this.loadOffspringContext();
    } else {
      this.offspringContext = undefined;
      this.offspringId = undefined;
      this.isLoading = false;
      this.cdr.detectChanges();
    }
  }

  readonly formatDate = formatShortAge;

  /**
   * Load offspring context for the message thread
   */
  loadOffspringContext(): void {
    if (!this.offspringId) {
      this.isLoading = false;
      this.cdr.detectChanges();
      return;
    }

    this.isLoading = true;
    this.offspringService.getPublicOffspring(this.offspringId).subscribe({
      next: (offspring) => {
        this.offspringContext = {
          id: offspring.id,
          name: offspring.name || 'Unnamed',
          breed_name: offspring.breed?.name || 'Unknown',
          gender: offspring.gender,
          age: offspring.age || '',
          primary_image_url: offspring.primary_image?.image_url,
          status: offspring.status || 'available',
          price: offspring.price ?? undefined
        };
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error loading offspring context:', error);
        // Don't show error toast, just continue without offspring context
        this.offspringContext = undefined;
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  /**
   * Navigate back
   */
  goBack(): void {
    // Use browser history to go back to previous page
    this.location.back();
  }
}

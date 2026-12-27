import { Component, OnInit, ChangeDetectorRef, Input, DestroyRef, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService, MessageListItem } from '../../../services/message.service';
import { AuthService } from '../../../services/auth.service';
import { SupportRole, SupportService, SupportStatus } from '../../../services/support.service';
import { MessageThread, groupIntoThreads } from '../../../utils/message-threads';
import { SupportRequestsComponent } from '../../support-requests/support-requests.component';
import { ToastService } from '../../../services/toast.service';
import { FilterConfig, FilterValues } from '../../shared/filter-widget/filter-widget.component';
import { PageHeaderConfig } from '../../page-header/page-header.component';

@Component({
  selector: 'app-messages-list',
  standalone: false,
  templateUrl: './messages-list.component.html',
  styleUrls: ['./messages-list.component.css']
})
export class MessagesListComponent implements OnInit {
  /** True when shown inside the dashboard, which already has the page h1. */
  @Input() embedded = false;
  
  headerConfig: PageHeaderConfig = {
    title: 'Messages',
    icon: 'bi bi-envelope',
    showLayoutSwitcher: false,
    showSearch: true,
    searchPlaceholder: 'Search messages…',
    showActionButton: true,
    actionButtonIcon: 'bi bi-arrow-clockwise',
    actionButtonColor: 'var(--primary-color)',
    actionButtonTitle: 'Refresh'
  };
  messages: MessageListItem[] = [];
  threads: MessageThread[] = [];
  totalMessages: number = 0;
  unreadCount: number = 0;
  isLoading: boolean = false;
  searchTerm: string = '';
  
  // Filter widget configuration
  filterConfig: FilterConfig = {
    showLocation: false,
    showGender: false,
    showPetType: false,
    showStatus: true,
    showBreed: false,
    showHealthRecords: false,
    showSortOrder: true
  };
  
  // Current filter values
  currentFilters: FilterValues = {};
  
  // Filters (for backward compatibility)
  statusFilter: 'all' | 'read' | 'unread' = 'all';
  
  // Pagination
  currentPage: number = 0;
  pageSize: number = 20;
  
  // Sorting
  sortOrder: 'newest' | 'oldest' = 'newest';

  // Support conversations
  supportRole: SupportRole = { is_support_agent: false, support_user_id: null };
  supportStatuses = new Map<string, SupportStatus>();
  openSupportRequests: number | null = null;
  /** Support agents: the list of all support requests (/messages?view=support). */
  private supportViewRequested = false;
  @ViewChild(SupportRequestsComponent) private supportRequests?: SupportRequestsComponent;
  private destroyRef = inject(DestroyRef);

  constructor(
    private messageService: MessageService,
    private authService: AuthService,
    private router: Router,
    private toastr: ToastService,
    private cdr: ChangeDetectorRef,
    private supportService: SupportService,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    // Configure status options based on user type
    this.filterConfig.statusOptions = [
      { value: 'all', label: 'All Messages' },
      { value: 'unread', label: this.isBreeder ? 'Unread' : 'Pending Response' },
      { value: 'read', label: this.isBreeder ? 'Read' : 'Responded' }
    ];
    
    // Arriving from a notification (/messages?messageId=…): open that conversation directly
    const messageId = this.router.parseUrl(this.router.url).queryParams['messageId'];
    if (messageId) {
      this.openConversationForMessage(messageId);
      return;
    }

    this.supportService.getRole().subscribe(role => {
      this.supportRole = role;
      this.updateHeader();
      if (role.is_support_agent && !this.embedded) this.loadOpenSupportTotal();
      this.cdr.detectChanges();
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.supportViewRequested = params.get('view') === 'support';
      this.updateHeader();
    });
    this.loadMessages();
  }

  get showSupportView(): boolean {
    return this.supportRole.is_support_agent && this.supportViewRequested && !this.embedded;
  }

  openView(view: 'inbox' | 'support'): void {
    // In the URL, so Back from a conversation returns to the same list
    this.router.navigate([], { queryParams: { view: view === 'support' ? 'support' : null }, replaceUrl: true });
  }

  /** The other side of this conversation is the official support account (not just someone named so). */
  isOfficialSupport(thread: MessageThread): boolean {
    return !!thread.support_request_id && thread.participant_id === this.supportRole.support_user_id;
  }

  private updateHeader(): void {
    this.headerConfig = { ...this.headerConfig, showSearch: !this.showSupportView };
  }

  private loadOpenSupportTotal(): void {
    this.supportService.listRequests({ status: 'open', limit: 1 }).subscribe({
      next: list => {
        this.openSupportRequests = list.total;
        this.cdr.detectChanges();
      },
      error: () => {}, // the tab just has no counter
    });
  }

  private loadSupportStatuses(): void {
    if (!this.threads.some(t => t.support_request_id)) return;
    this.supportService.getStatuses().subscribe(statuses => {
      this.supportStatuses = statuses;
      this.cdr.detectChanges();
    });
  }

  private openConversationForMessage(messageId: string): void {
    const me = this.authService.currentUser?.id;
    this.messageService.getMessage(messageId).subscribe({
      next: (message: any) => {
        if (message.context_type === 'support') {
          this.router.navigate(['/messages/new'], { queryParams: { threadId: message.thread_id }, replaceUrl: true });
          return;
        }
        const otherParty = message.sender_id === me ? message.receiver_id : message.sender_id;
        const queryParams: any = { breederId: otherParty };
        if (message.thread_id) queryParams.threadId = message.thread_id;
        const offspringId = message.offspring_id ?? (message.context_type === 'offspring' ? message.context_id : undefined);
        if (offspringId) queryParams.offspringId = offspringId;
        this.router.navigate(['/messages/new'], { queryParams, replaceUrl: true });
      },
      // Message gone or not accessible: just show the list
      error: () => this.loadMessages(),
    });
  }

  /**
   * Load messages from API
   */
  loadMessages(): void {
    this.isLoading = true;
    this.cdr.detectChanges(); // Force change detection
    
    const skip = this.currentPage * this.pageSize;

    this.messageService.getMessages(this.statusFilter, skip, this.pageSize, this.sortOrder)
      .subscribe({
        next: (response) => {
          this.messages = response.messages;
          this.totalMessages = response.total;
          this.unreadCount = response.unread_count;
          
          // Group messages into threads
          this.threads = groupIntoThreads(this.messages);
          this.loadSupportStatuses();
          
          this.isLoading = false;
          this.cdr.detectChanges(); // Force change detection after data loads
        },
        error: (error) => {
          console.error('Error loading messages:', error);
          this.toastr.error('Failed to load messages', 'Error');
          this.isLoading = false;
          this.cdr.detectChanges(); // Force change detection on error
        }
      });
  }

  /**
   * Handle filter changes from filter widget
   */
  onWidgetFilterChange(filters: FilterValues): void {
    this.currentFilters = filters;
    
    // Map filter values to component state
    if (filters.status) {
      this.statusFilter = filters.status as 'all' | 'read' | 'unread';
    } else {
      this.statusFilter = 'all';
    }
    
    if (filters.sortOrder) {
      this.sortOrder = filters.sortOrder as 'newest' | 'oldest';
    }
    
    this.currentPage = 0;
    this.loadMessages();
  }

  /**
   * Handle clear filters from filter widget
   */
  onWidgetClearFilters(): void {
    this.currentFilters = {};
    this.statusFilter = 'all';
    this.sortOrder = 'newest';
    this.currentPage = 0;
    this.loadMessages();
  }

  /**
   * Change status filter
   */
  onFilterChange(filter: 'all' | 'read' | 'unread'): void {
    this.statusFilter = filter;
    this.currentPage = 0;
    this.loadMessages();
  }

  /**
   * Change sort order
   */
  onSortChange(sort: 'newest' | 'oldest'): void {
    this.sortOrder = sort;
    this.currentPage = 0;
    this.loadMessages();
  }

  /**
   * Go to next page
   */
  nextPage(): void {
    if (this.hasNextPage()) {
      this.currentPage++;
      this.loadMessages();
    }
  }

  /**
   * Go to previous page
   */
  previousPage(): void {
    if (this.hasPreviousPage()) {
      this.currentPage--;
      this.loadMessages();
    }
  }

  /**
   * Check if there's a next page
   */
  hasNextPage(): boolean {
    return (this.currentPage + 1) * this.pageSize < this.totalMessages;
  }

  /**
   * Check if there's a previous page
   */
  hasPreviousPage(): boolean {
    return this.currentPage > 0;
  }

  /**
   * Get current page range text
   */
  getPageRangeText(): string {
    const start = this.currentPage * this.pageSize + 1;
    const end = Math.min((this.currentPage + 1) * this.pageSize, this.totalMessages);
    return `${start}-${end} of ${this.totalMessages}`;
  }

  /**
   * View message details - navigate directly to conversation
   */
  viewThread(thread: MessageThread): void {
    const queryParams: any = { breederId: thread.participant_id };

    if (thread.thread_id) {
      queryParams.threadId = thread.thread_id;
    }

    if (thread.offspring_id) {
      queryParams.offspringId = thread.offspring_id;
    }

    this.router.navigate(['/messages/new'], { queryParams });
  }

  /**
   * Format date to relative time
   */
  formatDate(dateString: string): string {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) {
      return 'Just now';
    } else if (diffMins < 60) {
      return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
    } else if (diffHours < 24) {
      return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    } else if (diffDays < 7) {
      return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    } else {
      return date.toLocaleDateString();
    }
  }

  /**
   * Get status badge class for thread
   */
  getThreadStatusClass(thread: MessageThread): string {
    // For now, just use read/unread status since we don't have responded_at
    if (thread.unread_count > 0) {
      return 'status-unread';
    } else {
      return 'status-read';
    }
  }

  /**
   * Get status text for thread
   */
  getThreadStatusText(thread: MessageThread): string {
    // Show unread count or read status
    if (thread.unread_count > 0) {
      return `${thread.unread_count} New`;
    } else {
      return 'Read';
    }
  }

  /**
   * Refresh messages
   */
  refresh(): void {
    if (this.showSupportView) {
      this.supportRequests?.load();
      return;
    }
    this.loadMessages();
  }
  
  onSearchTermChange(term: string): void {
    this.searchTerm = term;
    this.currentPage = 0;
    this.loadMessages();
  }
  
  onRefreshClick(): void {
    this.refresh();
  }

  /**
   * Check if current user is a breeder
   */
  get isBreeder(): boolean {
    return this.authService.isBreeder;
  }

  /**
   * Check if current user is a pet seeker
   */
  get isPetSeeker(): boolean {
    return this.authService.isPetSeeker;
  }

  /**
   * Get appropriate subtitle based on user type
   */
  getSubtitle(): string {
    if (this.isBreeder) {
      return 'Manage inquiries from pet seekers';
    } else {
      return 'View your conversations with breeders';
    }
  }

  /**
   * Get appropriate empty state message based on user type and filter
   */
  getEmptyStateMessage(): string {
    if (this.statusFilter === 'all') {
      return this.isBreeder 
        ? "Messages from pet seekers will appear here."
        : "You haven't sent any messages to breeders yet.";
    } else if (this.statusFilter === 'unread') {
      return this.isBreeder
        ? "You don't have any unread messages."
        : "You don't have any messages without responses.";
    } else {
      return this.isBreeder
        ? "You don't have any read messages."
        : "You don't have any messages with responses.";
    }
  }
}

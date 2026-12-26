import {
  ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { PetDocument } from '../../models/pet-document';
import {
  DOCUMENT_ACCEPT, MAX_PET_DOCUMENTS, petDocumentUrl, prepareDocument, scanName,
} from '../../utils/pet-documents';

let nextId = 0;

/**
 * Documents of a pet that is being added: large previews of the picked files, plus the
 * ones already stored (scanned with the phone after the pet was saved).
 *
 * Like <app-photo-uploader> it's stateless about files: the parent owns the `File[]`,
 * uploads them, and deletes stored documents when `storedRemove` asks.
 */
@Component({
  selector: 'app-pet-document-picker',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pet-document-picker.component.html',
  styleUrls: ['./pet-document-picker.component.css'],
})
export class PetDocumentPickerComponent implements OnChanges, OnDestroy {
  @Input() files: File[] = [];
  @Output() filesChange = new EventEmitter<File[]>();
  @Input() stored: PetDocument[] = [];
  @Output() storedRemove = new EventEmitter<PetDocument>();
  @Input() max = MAX_PET_DOCUMENTS;
  /** No new files while the form uploads. */
  @Input() disabled = false;
  /** True while picked files are checked and converted: don't save yet. */
  @Output() preparing = new EventEmitter<boolean>();

  @ViewChild('fileInput') fileInput: ElementRef<HTMLInputElement>;
  @ViewChild('cameraInput') cameraInput: ElementRef<HTMLInputElement>;

  readonly id = `pet-document-picker-${nextId++}`;
  readonly accept = DOCUMENT_ACCEPT;
  readonly storedUrl = petDocumentUrl;
  dragOver = false;
  /** Files that weren't added, and why. */
  notice = '';

  private urls = new Map<File, string>();
  private dragDepth = 0;
  /** Bumped by cancel(), so a conversion still running is thrown away. */
  private session = 0;
  /** Batches still being converted; a second one can be picked while the first runs. */
  private converting = 0;

  constructor(private cdr: ChangeDetectorRef) {}

  get total(): number {
    return this.stored.length + this.files.length;
  }

  get remaining(): number {
    return Math.max(0, this.max - this.total);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['files']) return;
    for (const [file, url] of this.urls) {
      if (!this.files.includes(file)) {
        URL.revokeObjectURL(url);
        this.urls.delete(file);
      }
    }
    if (this.files.length === 0) this.notice = '';
  }

  ngOnDestroy(): void {
    this.cancel();
    this.urls.forEach(url => URL.revokeObjectURL(url));
  }

  /** The form was closed or emptied: files still being converted aren't wanted any more. */
  cancel(): void {
    this.session++;
    this.converting = 0;
    this.preparing.emit(false);
  }

  isImage(type: string): boolean {
    return type.startsWith('image/');
  }

  previewUrl(file: File): string {
    let url = this.urls.get(file);
    if (!url) this.urls.set(file, url = URL.createObjectURL(file));
    return url;
  }

  openPicker(): void {
    this.fileInput?.nativeElement.click();
  }

  openCamera(): void {
    this.cameraInput?.nativeElement.click();
  }

  onInputChange(event: Event, fromCamera = false): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';  // the same file can be picked again
    this.addFiles(files, fromCamera);
  }

  async addFiles(incoming: File[], fromCamera = false): Promise<void> {
    if (!incoming.length || this.disabled) return;
    const session = this.session;
    this.converting++;
    this.preparing.emit(true);
    const shotAt = new Date();
    const ready: File[] = [];
    const problems: string[] = [];
    for (const file of incoming) {
      try {
        const doc = await prepareDocument(file);
        ready.push(fromCamera ? new File([doc], scanName(doc, shotAt), { type: doc.type }) : doc);
      } catch (err) {
        problems.push(`${file.name}: ${(err as Error).message}`);
      }
    }
    if (session !== this.session) return;
    this.converting--;
    if (this.converting === 0) this.preparing.emit(false);
    const accepted = ready.slice(0, this.remaining);
    const over = ready.length - accepted.length;
    if (over > 0) problems.push(`${over} skipped, the limit is ${this.max} documents.`);
    if (accepted.length) {
      this.files = [...this.files, ...accepted];
      this.filesChange.emit(this.files);
    }
    this.notice = problems.join(' ');
    this.cdr.markForCheck();
  }

  remove(file: File): void {
    this.notice = '';
    this.filesChange.emit(this.files.filter(f => f !== file));
  }

  private isFileDrag(e: DragEvent): boolean {
    return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
  }

  onDragEnter(e: DragEvent): void {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    this.dragDepth++;
    this.dragOver = true;
  }

  onDragOver(e: DragEvent): void {
    if (this.isFileDrag(e)) e.preventDefault();
  }

  onDragLeave(e: DragEvent): void {
    if (!this.isFileDrag(e)) return;
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.dragOver = false;
  }

  onDrop(e: DragEvent): void {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    this.dragDepth = 0;
    this.dragOver = false;
    this.addFiles(Array.from(e.dataTransfer?.files ?? []));
  }

  trackByFile = (_: number, file: File) => file;
  trackById = (_: number, doc: PetDocument) => doc.id;
}

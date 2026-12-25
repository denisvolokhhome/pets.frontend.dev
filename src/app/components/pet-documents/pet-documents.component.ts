import { Component, Input, OnInit, OnChanges, SimpleChanges, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from 'src/app/services/data.service';
import { ConfirmService } from 'src/app/services/confirm.service';
import { ToastService } from 'src/app/services/toast.service';
import { map } from 'rxjs';
import { openWithFreshLink } from '../shared/fresh-link';
import { PetDocument } from 'src/app/models/pet-document';
import { documentProblem, petDocumentUrl } from 'src/app/utils/pet-documents';

@Component({
  selector: 'app-pet-documents',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pet-documents.component.html',
  styleUrls: ['./pet-documents.component.css']
})
export class PetDocumentsComponent implements OnInit, OnChanges {
  @Input() petId?: string;
  @Input() petName?: string;

  documents: PetDocument[] = [];
  isLoading = false;
  isUploading = false;

  constructor(private toastService: ToastService,
    private confirmService: ConfirmService,
    private dataService: DataService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    if (this.petId) this.loadDocuments();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['petId'] && this.petId) {
      this.loadDocuments();
    }
  }

  loadDocuments(): void {
    if (!this.petId) return;
    this.isLoading = true;
    this.dataService.getPetDocuments(this.petId).subscribe({
      next: (docs) => { this.documents = docs; this.markFresh(docs); this.isLoading = false; this.cdr.detectChanges(); },
      error: () => { this.isLoading = false; this.cdr.detectChanges(); }
    });
  }

  onFileSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files?.length || !this.petId) return;

    const file = input.files[0];
    const problem = documentProblem(file);
    if (problem) {
      this.toastService.error(problem);
      input.value = '';
      return;
    }

    this.isUploading = true;
    this.dataService.uploadPetDocument(this.petId, file).subscribe({
      next: (doc) => {
        this.documents.push(doc);
        this.markFresh([doc]);
        this.isUploading = false;
        input.value = '';
        this.cdr.detectChanges();
      },
      error: () => {
        this.isUploading = false;
        input.value = '';
        this.cdr.detectChanges();
      }
    });
  }

  async deleteDocument(doc: PetDocument): Promise<void> {
    if (!this.petId || !(await this.confirmService.confirm({ title: 'Delete document?', message: `"${doc.file_name}" will be permanently removed.`, confirmText: 'Delete', danger: true }))) return;
    this.dataService.deletePetDocument(this.petId, doc.id).subscribe({
      next: () => { this.documents = this.documents.filter(d => d.id !== doc.id); this.cdr.detectChanges(); },
      error: () => {}
    });
  }

  /** When each document's signed link was issued (links expire after 15 minutes). */
  private linkIssuedAt = new Map<number, number>();

  private markFresh(docs: PetDocument[]): void {
    const now = Date.now();
    docs.forEach(d => this.linkIssuedAt.set(d.id, now));
  }

  /** Re-sign the link first if this page has been open a while (see openWithFreshLink). */
  openDoc(event: MouseEvent, doc: PetDocument): void {
    if (!this.petId) return;
    const id = this.petId;
    openWithFreshLink(event, this.linkIssuedAt.get(doc.id) ?? 0, () =>
      this.dataService.getPetDocuments(id).pipe(map((docs: PetDocument[]) => {
        this.documents = docs;
        this.markFresh(docs);
        this.cdr.detectChanges();
        const fresh = docs.find(d => d.id === doc.id);
        return fresh ? this.getDocUrl(fresh) : null;
      })),
      () => this.toastService.error('This document is no longer available.'));
  }

  getDocUrl(doc: PetDocument): string {
    return petDocumentUrl(doc);
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  isPdf(doc: PetDocument): boolean {
    return doc.file_type === 'application/pdf';
  }

  isImage(doc: PetDocument): boolean {
    return doc.file_type.startsWith('image/');
  }
}

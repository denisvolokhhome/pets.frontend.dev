import { Component, Input, OnInit, OnChanges, OnDestroy, SimpleChanges, Output, EventEmitter, ChangeDetectorRef } from '@angular/core';
import { Subscription } from 'rxjs';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { IBreed } from 'src/app/models/breed';
import { ILocation } from 'src/app/models/location';
import { IPet } from 'src/app/models/pet';
import { getPetTypeLabel, getPetTypeIconClass } from 'src/app/models/pet-type';
import { DataService } from 'src/app/services/data.service';
import { ModalService } from 'src/app/services/modal.service';
import { DatePipe } from '@angular/common';
import { ConfirmService } from 'src/app/services/confirm.service';
import { ToastService } from 'src/app/services/toast.service';
import { UploaderPhoto } from '../photo-uploader/photo-uploader.component';
import { MAX_PET_PHOTOS, petImageUrl, petPhotosInOrder } from 'src/app/services/photo-capture.service';

/** A stored pet photo as the edit dialog and the photo uploader see it. */
interface EditablePhoto extends UploaderPhoto {
  id: number | null;
  is_primary: boolean;
}

@Component({
  standalone: false,
  selector: 'app-pet-edit',
  templateUrl: './pet-edit.component.html',
  styleUrls: ['./pet-edit.component.css']
})
export class PetEditComponent implements OnInit, OnChanges, OnDestroy {

  constructor(
    private toastService: ToastService,
    private confirmService: ConfirmService,
    private DataService: DataService,
    private modalService: ModalService,
    private cdr: ChangeDetectorRef
  ){
    this.maxDate = new Date();
  }

  @Input() pet: IPet
  @Output() petUpdated = new EventEmitter<void>();

  breeds: IBreed[];
  filteredBreeds: IBreed[] = [];
  showBreedDropdown: boolean = false;
  locations: ILocation[];
  pets: IPet[] = [];
  maxDate: Date;
  /** New photos, uploaded after the pet is saved. Previews live in <app-photo-uploader>. */
  imageFiles: File[] = [];
  /** Photos already stored, in display order (the main photo first). */
  existingImages: EditablePhoto[] = [];
  rotatingImageId: number | null = null;
  /** True while a set-primary request is in flight. */
  isSettingPrimary = false;
  /** True while the save (update + photo uploads) is in flight; blocks repeat submits. */
  isSaving = false;
  /** True while a photo reorder request is in flight; blocks overlapping reorders. */
  isReordering = false;
  readonly MAX_PHOTOS = MAX_PET_PHOTOS;
  /** The dialog is open ("Upload from phone" waits for photos only then). */
  modalOpen = false;
  private modalSub?: Subscription;
  private phoneRefreshSub?: Subscription;
  /**
   * Bumped by every change to the stored photos made here, so a phone refresh
   * that started before it can't bring back a deleted photo or an old order.
   */
  private photoChanges = 0;
  private photoIdsFor: EditablePhoto[] | null = null;
  private photoIds: number[] = [];

  private photoUrl(img: { image_url?: string; image_path?: string }): string {
    return petImageUrl(img);
  }

  /** Ids of the stored photos (same array until they change, for change detection). */
  get storedPhotoIds(): number[] {
    if (this.photoIdsFor !== this.existingImages) {
      this.photoIdsFor = this.existingImages;
      this.photoIds = this.existingImages.map(img => img.id).filter((id): id is number => id !== null);
    }
    return this.photoIds;
  }

  private get photosBusy(): boolean {
    return this.isReordering || this.isSettingPrimary || this.rotatingImageId !== null;
  }

  /** "Upload from phone" is waiting: pick up photos the phone has uploaded since. */
  refreshPhotosFromPhone(): void {
    if (!this.pet?.id || this.photosBusy || (this.phoneRefreshSub && !this.phoneRefreshSub.closed)) return;
    const changes = this.photoChanges;
    const petId = this.pet.id;
    this.phoneRefreshSub = this.DataService.getPet(petId).subscribe({
      next: fresh => {
        if (changes !== this.photoChanges || this.photosBusy || this.pet?.id !== petId) return;
        this.mergeStoredPhotos(fresh);
      },
      error: () => { /* transient; the next tick tries again */ },
    });
  }

  /**
   * Takes photos added elsewhere (the phone) into the list without disturbing it:
   * the order on screen stays, new photos go to the end, gone ones drop out.
   */
  mergeStoredPhotos(fresh: IPet): void {
    const server = petPhotosInOrder(fresh);
    const byId = new Map(server.map(img => [img.id, img]));
    const current = this.existingImages.filter(img => img.id !== null);
    const same = current.length === server.length && current.every(img => byId.has(img.id!));
    if (same) return;
    const known = new Set(current.map(img => img.id));
    const kept = current.filter(img => byId.has(img.id!)).map(img => ({ ...img, is_primary: byId.get(img.id!)!.is_primary }));
    const added = server.filter(img => !known.has(img.id)).map(img => ({ id: img.id, url: this.photoUrl(img), is_primary: img.is_primary }));
    const next = [...kept, ...added];
    // The first upload to a pet without photos becomes its main photo on the server
    const primary = next.find(img => img.is_primary);
    this.existingImages = primary && next[0] !== primary ? [primary, ...next.filter(img => img !== primary)] : next;
    this.pet.images = fresh.images;
    this.pet.image_path = fresh.image_path;
    this.pet.image_url = fresh.image_url;
    this.petUpdated.emit();
    this.cdr.detectChanges();
  }

  async removeExistingImage(imageId: number): Promise<void> {
    if (await this.confirmService.confirm({ title: 'Delete photo?', message: 'This photo will be permanently removed.', confirmText: 'Delete', danger: true })) {
      this.photoChanges++;
      this.DataService.deletePetImage(this.pet.id, imageId).subscribe({
        next: () => {
          this.photoChanges++;
          // Remove from local array
          this.existingImages = this.existingImages.filter(img => img.id !== imageId);
          this.cdr.detectChanges();
          // Reload pet data to get updated images
          this.reloadPetData();
        },
        error: (error) => {
          console.error('Error deleting image:', error);
          this.toastService.error('Failed to delete image. Please try again.');
        }
      });
    }
  }

  setPrimaryImage(image: EditablePhoto): void {
    if (!this.pet || !image.id) return;

    this.isSettingPrimary = true;
    this.photoChanges++;
    this.DataService.setPrimaryPetImage(this.pet.id, image.id).subscribe({
      next: () => {
        this.photoChanges++;
        this.isSettingPrimary = false;
        // Update local state
        this.existingImages = this.existingImages.map(img => ({
          ...img,
          is_primary: img.id === image.id
        }));
        this.petUpdated.emit();
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        this.isSettingPrimary = false;
        console.error('Error setting primary image:', error);
        this.toastService.error('Failed to set primary image. Please try again.');
        this.cdr.detectChanges();
      }
    });
  }

  rotateImage(image: EditablePhoto): void {
    if (!this.pet || !image.id || this.rotatingImageId !== null) return;
    this.rotatingImageId = image.id;
    this.photoChanges++;
    this.DataService.rotatePetImage(this.pet.id, image.id, 90).subscribe({
      next: (updatedPet: IPet) => {
        this.photoChanges++;
        const rotated = updatedPet.images?.find(img => img.id === image.id);
        if (rotated) {
          const url = this.photoUrl(rotated);
          this.existingImages = this.existingImages.map(img => img.id === image.id ? { ...img, url } : img);
        }
        // The file got a new name: keep the input pet in sync and refresh the list behind.
        this.pet!.images = updatedPet.images;
        this.pet!.image_path = updatedPet.image_path;
        this.pet!.image_url = updatedPet.image_url;
        this.rotatingImageId = null;
        this.petUpdated.emit();
        this.cdr.detectChanges();
      },
      error: () => {
        this.rotatingImageId = null;
        this.toastService.error('Failed to rotate photo. Please try again.');
        this.cdr.detectChanges();
      }
    });
  }

  /**
   * New order from the photo uploader (drag, Shift+arrows or "make main").
   * Saves the order, then makes the first photo the primary one if it isn't.
   */
  onExistingReorder(next: EditablePhoto[]): void {
    if (!this.pet || this.isReordering) return;
    const previous = this.existingImages;
    this.existingImages = next;
    this.reorderImages(previous);
  }

  reorderImages(previous: EditablePhoto[] = this.existingImages): void {
    if (!this.pet) return;

    const imageIds = this.existingImages.map(img => img.id).filter(id => id !== null);
    this.isReordering = true;
    this.photoChanges++;
    this.DataService.reorderPetImages(this.pet.id, imageIds).subscribe({
      next: (updatedImages: any[]) => {
        this.photoChanges++;
        this.isReordering = false;
        // Keep the order we asked for; take the URLs and primary flag from the server.
        const byId = new Map(updatedImages.map((img: any) => [img.id, img]));
        this.existingImages = this.existingImages.map(img => {
          const fresh = byId.get(img.id);
          return fresh ? { id: fresh.id, url: this.photoUrl(fresh), is_primary: fresh.is_primary } : img;
        });
        const first = this.existingImages[0];
        if (first?.id && !first.is_primary) {
          this.setPrimaryImage(first);
        } else {
          this.petUpdated.emit();
        }
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        this.isReordering = false;
        this.existingImages = previous;
        console.error('Error reordering images:', error);
        this.toastService.error('Failed to reorder images. Please try again.');
        this.cdr.detectChanges();
      }
    });
  }

  reloadPetData(): void {
    // Reload the pet to get updated images
    this.photoChanges++;
    this.DataService.getPet(this.pet.id).subscribe({
      next: (updatedPet) => {
        this.pet = updatedPet;
        this.loadExistingImages();
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error reloading pet data:', error);
      }
    });
  }

  getPetTypeLabel(): string {
    if (!this.pet || !this.breeds) return 'Not specified';
    
    const breed = this.breeds.find(b => b.id === this.pet.breed_id);
    if (breed && breed.kind) {
      return getPetTypeLabel(breed.kind);
    }
    
    return 'Not specified';
  }

  getPetTypeIconClass(): string {
    const breed = this.pet && this.breeds?.find(b => b.id === this.pet.breed_id);
    return getPetTypeIconClass(breed?.kind);
  }

  ngOnInit(): void {
    this.modalSub = this.modalService.getModalState('editPetModal').subscribe(open => this.modalOpen = open);

    this.DataService.getBreeds().subscribe(breeds => {
      this.breeds = breeds;
      this.filteredBreeds = breeds;
    })

    this.DataService.getLocations(localStorage.getItem('id')).subscribe(locations => {
      this.locations = locations;
    })
    
    // Load existing images if pet is already set
    if (this.pet) {
      this.loadExistingImages();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['pet'] && this.pet) {
      // Clear image arrays first to prevent showing previous pet's images
      this.imageFiles = [];
      this.existingImages = [];
      this.populateForm();
      this.loadExistingImages();
    }
  }

  ngOnDestroy(): void {
    this.modalSub?.unsubscribe();
    this.phoneRefreshSub?.unsubscribe();
  }

  loadExistingImages(): void {
    if (!this.pet) return;

    // Load images from the images array (new multi-image support)
    if (this.pet.images && this.pet.images.length > 0) {
      this.existingImages = petPhotosInOrder(this.pet).map(img => ({
        id: img.id,
        url: this.photoUrl(img),
        is_primary: img.is_primary
      }));
    }
    // Fallback to legacy single image field (can't be changed here: no id)
    else if (this.pet.image_path) {
      this.existingImages = [{
        id: null,
        url: this.photoUrl({ image_url: this.pet.image_url, image_path: this.pet.image_path }),
        is_primary: true
      }];
    } else {
      this.existingImages = [];
    }
  }

  populateForm(): void {
    if (!this.pet) return;

    // Clear new photos
    this.imageFiles = [];

    // Populate form with pet data (only editable fields)
    this.form.patchValue({
      name: this.pet.name || '',
      pet_desc: this.pet.description || '',
      weight: this.pet.weight?.toString() || '',
      location_name: this.pet.location_name || '',
      has_vaccination: !!(this.pet.has_vaccination),
      has_microchip: !!(this.pet.has_microchip),
      has_healthcertificate: !!(this.pet.has_healthcertificate),
      has_dewormed: !!(this.pet.has_dewormed),
      has_birthcertificate: !!(this.pet.has_birthcertificate)
    });
  }

  filterBreeds(event: any): void {
    const searchTerm = event.target.value.toLowerCase();
    if (!searchTerm) {
      this.filteredBreeds = this.breeds;
    } else {
      this.filteredBreeds = this.breeds.filter(breed =>
        breed.name.toLowerCase().includes(searchTerm)
      );
    }
    this.showBreedDropdown = true;
  }

  selectBreed(breedName: string): void {
    this.showBreedDropdown = false;
  }

  onBreedBlur(): void {
    // Delay to allow click event on dropdown item to fire
    setTimeout(() => {
      this.showBreedDropdown = false;
    }, 200);
  }

  modalClose(): void {
    this.modalService.close('editPetModal');
  }

  getBreedName(): string {
    if (!this.pet || !this.breeds) return '';
    
    // Try breed_name first (if it exists from old data)
    if (this.pet.breed_name) {
      return this.pet.breed_name;
    }
    
    // Otherwise look up by breed_id
    if (this.pet.breed_id) {
      const breed = this.breeds.find(b => b.id === this.pet.breed_id);
      return breed ? breed.name : '';
    }
    
    return '';
  }

  getImageUrl(imagePath: string | undefined): string {
    if (!imagePath) return '';
    
    // Backend returns 'app/filename.png', just prepend storage URL
    const apiHost = this.DataService.apiurl.replace('/api', '');
    return `${apiHost}/storage/${imagePath}`;
  }



    form = new FormGroup({
      name: new FormControl<string>('', [
        Validators.required
      ]),
      pet_desc: new FormControl<string>('', [
        Validators.minLength(0),
        Validators.maxLength(200),
      ]),
      weight: new FormControl('', [
        Validators.required
      ]),
      location_name: new FormControl('', [
        Validators.required
      ]),
      image: new FormControl(''),
      imageSource: new FormControl(''),
      has_vaccination: new FormControl<boolean>(false),
      has_microchip: new FormControl<boolean>(false),
      has_healthcertificate: new FormControl<boolean>(false),
      has_dewormed: new FormControl<boolean>(false),
      has_birthcertificate: new FormControl<boolean>(false)
    });

    get name() {
      return this.form.controls.name as FormControl;
    }

    get description() {
      return this.form.controls.pet_desc as FormControl;
    }

    get weight() {
      return this.form.controls.weight as FormControl;
    }

    get location_name() {
      return this.form.controls.location_name as FormControl;
    }

    get image() {
      return this.form.controls.image as FormControl;
    }

    submit(): void {
      if (!this.pet || this.isSaving) return;
      this.isSaving = true;

      // Use existing pet data for read-only fields (breed_id, date_of_birth, gender, is_puppy)
      // Find location ID from location name
      const selectedLocation = this.locations.find(l => l.name === this.form.value.location_name);
      const locationId = selectedLocation ? selectedLocation.id : null;

      const updateData = {
        name: this.form.value.name as string,
        breed_id: this.pet.breed_id, // Use existing breed_id
        description: this.form.value.pet_desc as string,
        date_of_birth: this.pet.date_of_birth, // Use existing date
        gender: this.pet.gender, // Use existing gender
        weight: parseFloat(this.form.value.weight as string),
        location_id: locationId,
        is_puppy: this.pet.is_puppy, // Use existing is_puppy value
        has_microchip: !!this.form.value.has_microchip,
        has_vaccination: !!this.form.value.has_vaccination,
        has_healthcertificate: !!this.form.value.has_healthcertificate,
        has_dewormed: !!this.form.value.has_dewormed,
        has_birthcertificate: !!this.form.value.has_birthcertificate
      };

      // First update the pet data
      this.DataService.updatePet(this.pet.id, updateData).subscribe({
        next: () => {
          // If there are new images to upload, upload them sequentially
          if (this.imageFiles.length > 0) {
            this.uploadImagesSequentially(0);
          } else {
            this.finishSave();
          }
        },
        error: (error) => {
          this.isSaving = false;
          console.error('Error updating pet:', error);
          this.toastService.error('Failed to update pet. Please try again.');
        }
      });
    }

    private failedImageUploads = 0;

    /** Close the modal, confirm the save and let the host refresh. */
    private finishSave(): void {
      this.isSaving = false;
      this.imageFiles = [];
      this.modalService.close('editPetModal');
      this.toastService.success(`${this.form.value.name} was updated`, 'Changes saved');
      if (this.failedImageUploads > 0) {
        this.toastService.warning(`${this.failedImageUploads} photo(s) could not be uploaded.`, 'Some photos failed');
        this.failedImageUploads = 0;
      }
      this.petUpdated.emit();
    }

    private uploadImagesSequentially(index: number): void {
      if (index >= this.imageFiles.length) {
        this.finishSave();
        return;
      }

      this.DataService.uploadPetImage(this.pet.id, this.imageFiles[index]).subscribe({
        next: () => {
          // Upload next image
          this.uploadImagesSequentially(index + 1);
        },
        error: (error) => {
          console.error(`Error uploading image ${index + 1}:`, error);
          this.failedImageUploads++;
          // Continue with next image even if one fails
          this.uploadImagesSequentially(index + 1);
        }
      });
    }

  }





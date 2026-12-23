import { ChangeDetectorRef } from '@angular/core';
import { of, throwError } from 'rxjs';
import { PetEditComponent } from './pet-edit.component';
import { DataService } from 'src/app/services/data.service';
import { ModalService } from 'src/app/services/modal.service';
import { ConfirmService } from 'src/app/services/confirm.service';
import { ToastService } from 'src/app/services/toast.service';

const img = (id: number, primary = false) => ({
  id, pet_id: 'p-1', image_path: `app/${id}.png`, image_file_name: `${id}.png`, image_url: `/storage/app/${id}.png`,
  display_order: id, is_primary: primary, created_at: '2026-12-01',
});
const pet = (images: any[]) => ({ id: 'p-1', name: 'Luna', images } as any);

describe('PetEditComponent stored photos', () => {
  let c: PetEditComponent;
  let data: jasmine.SpyObj<DataService>;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(() => {
    data = jasmine.createSpyObj('DataService', ['getPet', 'reorderPetImages', 'setPrimaryPetImage']);
    toast = jasmine.createSpyObj('ToastService', ['error', 'success', 'warning']);
    c = new PetEditComponent(toast, {} as ConfirmService, data, new ModalService(), { detectChanges() {} } as ChangeDetectorRef);
    c.pet = pet([img(1, true)]);
    c.loadExistingImages();
  });

  it('photos arriving from the phone are merged without any reorder or set-main call', () => {
    data.getPet.and.returnValue(of(pet([img(1, true), img(2), img(3)])));
    c.syncStoredPhotos();
    expect(c.existingImages.map(i => i.id)).toEqual([1, 2, 3]);
    expect(c.storedPhotoIds).toEqual([1, 2, 3]);
    expect(data.reorderPetImages).not.toHaveBeenCalled();
    expect(data.setPrimaryPetImage).not.toHaveBeenCalled();
  });

  it('a pet with no photos gets its first phone photo as the main one, still without reorder', () => {
    c.pet = pet([]);
    c.loadExistingImages();
    data.getPet.and.returnValue(of(pet([img(7, true), img(8)])));
    c.syncStoredPhotos();
    expect(c.existingImages.map(i => [i.id, i.is_primary])).toEqual([[7, true], [8, false]]);
    expect(data.reorderPetImages).not.toHaveBeenCalled();
  });

  it('make main on a photo that arrived live sends the exact id set once, first = new main', () => {
    data.getPet.and.returnValue(of(pet([img(1, true), img(2)])));
    c.syncStoredPhotos();
    data.reorderPetImages.and.returnValue(of([img(2, true), img(1)]));
    const [first, second] = c.existingImages;
    c.onExistingReorder([second, first]);
    expect(data.reorderPetImages).toHaveBeenCalledOnceWith('p-1', [2, 1]);
    expect(data.setPrimaryPetImage).not.toHaveBeenCalled();  // the server made it primary
    expect(c.existingImages.map(i => [i.id, i.is_primary])).toEqual([[2, true], [1, false]]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a failed reorder restores the order and catches up with photos stored meanwhile', () => {
    data.getPet.and.returnValue(of(pet([img(1, true), img(2)])));
    c.syncStoredPhotos();
    data.reorderPetImages.and.returnValue(throwError(() => new Error('image_ids must list every photo')));
    data.getPet.and.returnValue(of(pet([img(1, true), img(2), img(3)])));
    const [first, second] = c.existingImages;
    c.onExistingReorder([second, first]);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(c.existingImages.map(i => i.id)).toEqual([1, 2, 3]);
    expect(data.reorderPetImages).toHaveBeenCalledTimes(1);
  });
});

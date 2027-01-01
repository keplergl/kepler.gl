// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {useCallback, useEffect, useRef, useState} from 'react';
import styled from 'styled-components';

import {validateUrl} from '@kepler.gl/common-utils';
import {DatasetType, BitmapDatasetMetadata, BitmapBounds} from '@kepler.gl/constants';
import {MapState} from '@kepler.gl/types';
import {getBitmapBoundsFromMapState} from '@kepler.gl/utils';

import {MetaResponse, DatasetCreationAttributes, BITMAP_IMAGE_TYPES} from './common';
import {InputLight} from '../../common';
import TippyTooltip from '../../common/tippy-tooltip';

const TilesetInputContainer = styled.div`
  display: grid;
  grid-template-rows: repeat(auto, auto);
  row-gap: 12px;
  font-size: 12px;
`;

const BoundsGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
`;

const BoundsLabel = styled.label`
  font-size: 11px;
  color: ${props => props.theme.AZURE200};
  margin-bottom: 4px;
  display: block;
`;

const DropZone = styled.div<{isDragging: boolean}>`
  border: 2px dashed ${props => (props.isDragging ? props.theme.AZURE200 : props.theme.AZURE400)};
  border-radius: 4px;
  padding: 0 10px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  cursor: pointer;
  color: ${props => props.theme.AZURE200};
  font-size: 11px;
  transition: border-color 0.2s;

  &:hover {
    border-color: ${props => props.theme.AZURE200};
  }
`;

const ImageSourceRow = styled.div`
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
  align-items: end;
`;

const DropZoneWrapper = styled.div`
  position: relative;
`;

const ClearButton = styled.button`
  position: absolute;
  top: -6px;
  right: -6px;
  background: #ffffff;
  border: 2px solid ${props => props.theme.AZURE400};
  border-radius: 50%;
  color: ${props => props.theme.AZURE200};
  cursor: pointer;
  font-size: 10px;
  line-height: 1;
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  z-index: 1;

  &:hover {
    border-color: ${props => props.theme.AZURE200};
  }
`;

type BitmapFormProps = {
  setResponse: (response: MetaResponse) => void;
  /** Used to place the image over the current map view. */
  mapState?: MapState;
  /** An image file to load when the form opens, e.g. one dropped on Load Files. */
  initialFile?: File | null;
};

// Used when the map view is unknown.
const DEFAULT_BOUNDS: BitmapBounds = [-122.52, 37.7, -122.35, 37.82];

// Keep full precision: rounding can collapse a fitted image to zero width or height.
const formatBounds = (bounds: BitmapBounds) =>
  bounds.map(value => String(value)) as [string, string, string, string];

export function getDatasetAttributesFromBitmap({
  name,
  imageUrl,
  bounds,
  isDataUri
}: {
  name: string;
  imageUrl: string;
  bounds: BitmapBounds;
  isDataUri?: boolean;
}): DatasetCreationAttributes {
  return {
    name,
    type: DatasetType.BITMAP,
    metadata: {
      imageUrl,
      bounds,
      isDataUri
    } as BitmapDatasetMetadata
  };
}

const TilesetBitmapForm: React.FC<BitmapFormProps> = ({setResponse, mapState, initialFile}) => {
  const [layerName, setLayerName] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageDataUri, setImageDataUri] = useState<string>('');
  const [initialBounds] = useState(() =>
    formatBounds(getBitmapBoundsFromMapState(mapState) || DEFAULT_BOUNDS)
  );
  const [west, setWest] = useState<string>(initialBounds[0]);
  const [south, setSouth] = useState<string>(initialBounds[1]);
  const [east, setEast] = useState<string>(initialBounds[2]);
  const [north, setNorth] = useState<string>(initialBounds[3]);
  // Bounds the user typed are never replaced by the view fit.
  const boundsEditedRef = useRef(false);
  // True while the image size is loading, so the whole-view bounds are not added by mistake.
  const [isFittingImage, setIsFittingImage] = useState(false);
  const mapStateRef = useRef(mapState);
  mapStateRef.current = mapState;
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Each new image source bumps this, so an older file read that finishes late is ignored.
  const fileReadRef = useRef(0);

  const effectiveImageUrl = imageDataUri || imageUrl;
  const isDataUri = Boolean(imageDataUri);

  const setBounds = useCallback((bounds: BitmapBounds) => {
    const [w, s, e, n] = formatBounds(bounds);
    setWest(w);
    setSouth(s);
    setEast(e);
    setNorth(n);
  }, []);

  const onBoundChange = useCallback(
    (setter: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement>) => {
      boundsEditedRef.current = true;
      setIsFittingImage(false);
      setter(event.target.value);
    },
    []
  );

  // Fit the image inside the map view, keeping its aspect ratio, once its size is known.
  useEffect(() => {
    const viewBounds =
      effectiveImageUrl && !boundsEditedRef.current
        ? getBitmapBoundsFromMapState(mapStateRef.current)
        : null;
    if (!viewBounds) {
      setIsFittingImage(false);
      return;
    }
    setBounds(viewBounds);
    setIsFittingImage(true);
    const image = new Image();
    image.onload = () => {
      const fitted = getBitmapBoundsFromMapState(mapStateRef.current, {
        width: image.naturalWidth,
        height: image.naturalHeight
      });
      if (fitted && !boundsEditedRef.current) {
        setBounds(fitted);
      }
      setIsFittingImage(false);
    };
    // An image the browser can't decode keeps the whole-view bounds.
    image.onerror = () => setIsFittingImage(false);
    image.src = effectiveImageUrl;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [effectiveImageUrl, setBounds]);

  const onLayerNameChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setLayerName(event.target.value);
  }, []);

  const onImageUrlChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const newUrl = event.target.value;
      fileReadRef.current++;
      setImageUrl(newUrl);
      setImageDataUri('');
      setFileError(null);
      if (!layerName && validateUrl(newUrl)) {
        setLayerName('Bitmap Layer');
      }
    },
    [layerName]
  );

  const handleFile = useCallback((file: File) => {
    const readId = ++fileReadRef.current;
    if (!BITMAP_IMAGE_TYPES.includes(file.type)) {
      setFileError('Unsupported image format. Use PNG, JPEG, GIF, WebP, or TIFF.');
      return;
    }

    const MAX_SIZE = 10 * 1024 * 1024; // 10MB
    if (file.size > MAX_SIZE) {
      setFileError('Image is too large (max 10MB).');
      return;
    }

    setFileError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (readId !== fileReadRef.current) {
        return;
      }
      const dataUri = reader.result as string;
      setImageDataUri(dataUri);
      setImageUrl('');
      // The file name is only a fallback for a name the user hasn't typed.
      setLayerName(name => name || file.name.replace(/\.[^.]+$/, ''));
    };
    reader.onerror = () => {
      if (readId === fileReadRef.current) {
        setFileError('Failed to read file.');
      }
    };
    reader.readAsDataURL(file);
  }, []);

  useEffect(() => {
    if (initialFile) {
      handleFile(initialFile);
    }
  }, [initialFile, handleFile]);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setIsDragging(false);
      const files = event.dataTransfer?.files;
      if (files && files.length > 0) {
        handleFile(files[0]);
      }
    },
    [handleFile]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    setIsDragging(true);
  }, []);

  const onDragLeave = useCallback(() => {
    setIsDragging(false);
  }, []);

  const onFileInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files;
      if (files && files.length > 0) {
        handleFile(files[0]);
      }
    },
    [handleFile]
  );

  const onDropZoneClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const onClearImage = useCallback(() => {
    fileReadRef.current++;
    setImageDataUri('');
    setImageUrl('');
    setFileError(null);
  }, []);

  // Update response whenever form state changes
  useEffect(() => {
    if (fileError) {
      setResponse({
        metadata: null,
        dataset: null,
        loading: false,
        error: new Error(fileError)
      });
      return;
    }

    const boundsValid =
      west !== '' &&
      south !== '' &&
      east !== '' &&
      north !== '' &&
      !isNaN(Number(west)) &&
      !isNaN(Number(south)) &&
      !isNaN(Number(east)) &&
      !isNaN(Number(north));

    if (isFittingImage) {
      setResponse({
        metadata: {imagePreviewUrl: effectiveImageUrl},
        dataset: null,
        loading: true,
        error: null
      });
    } else if (layerName && effectiveImageUrl && boundsValid) {
      const bounds: BitmapBounds = [Number(west), Number(south), Number(east), Number(north)];
      const dataset = getDatasetAttributesFromBitmap({
        name: layerName,
        imageUrl: effectiveImageUrl,
        bounds,
        isDataUri
      });
      setResponse({
        metadata: {imagePreviewUrl: effectiveImageUrl},
        dataset,
        loading: false,
        error: null
      });
    } else {
      setResponse({
        metadata: effectiveImageUrl ? {imagePreviewUrl: effectiveImageUrl} : null,
        dataset: null,
        loading: false,
        error: null
      });
    }
  }, [
    setResponse,
    layerName,
    effectiveImageUrl,
    west,
    south,
    east,
    north,
    isDataUri,
    fileError,
    isFittingImage
  ]);

  return (
    <TilesetInputContainer>
      <div>
        <label htmlFor="bitmap-layer-name">Name</label>
        <InputLight
          id="bitmap-layer-name"
          placeholder="Name your bitmap layer"
          value={layerName}
          onChange={onLayerNameChange}
        />
      </div>

      <div>
        <label htmlFor="bitmap-url">Image source</label>
        <ImageSourceRow>
          <InputLight
            id="bitmap-url"
            placeholder="Image URL"
            value={imageUrl}
            onChange={onImageUrlChange}
            disabled={Boolean(imageDataUri)}
          />
          <DropZoneWrapper>
            {(imageDataUri || imageUrl) && (
              <TippyTooltip
                placement="top"
                delay={[500, 0]}
                render={() => <span role="tooltip">Clear image</span>}
              >
                <ClearButton onClick={onClearImage} aria-label="Clear image">
                  ✕
                </ClearButton>
              </TippyTooltip>
            )}
            <DropZone
              isDragging={isDragging}
              onDrop={onDrop}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onClick={onDropZoneClick}
            >
              {imageDataUri ? '✓ Local' : 'Drop / Select'}
            </DropZone>
          </DropZoneWrapper>
        </ImageSourceRow>
        <input
          ref={fileInputRef}
          type="file"
          accept={BITMAP_IMAGE_TYPES.join(',')}
          style={{display: 'none'}}
          onChange={onFileInputChange}
        />
        {fileError && (
          <div style={{color: '#ff5a5a', fontSize: '11px', marginTop: '4px'}}>{fileError}</div>
        )}
      </div>

      <div>
        <label>Bounds</label>
        <BoundsGrid>
          <div>
            <BoundsLabel htmlFor="bitmap-west">West (min lng)</BoundsLabel>
            <InputLight
              id="bitmap-west"
              placeholder="-180"
              value={west}
              onChange={onBoundChange(setWest)}
            />
          </div>
          <div>
            <BoundsLabel htmlFor="bitmap-east">East (max lng)</BoundsLabel>
            <InputLight
              id="bitmap-east"
              placeholder="180"
              value={east}
              onChange={onBoundChange(setEast)}
            />
          </div>
          <div>
            <BoundsLabel htmlFor="bitmap-south">South (min lat)</BoundsLabel>
            <InputLight
              id="bitmap-south"
              placeholder="-90"
              value={south}
              onChange={onBoundChange(setSouth)}
            />
          </div>
          <div>
            <BoundsLabel htmlFor="bitmap-north">North (max lat)</BoundsLabel>
            <InputLight
              id="bitmap-north"
              placeholder="90"
              value={north}
              onChange={onBoundChange(setNorth)}
            />
          </div>
        </BoundsGrid>
      </div>
    </TilesetInputContainer>
  );
};

export default TilesetBitmapForm;

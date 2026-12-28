// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

// SPDX-License-Identifier: MIT
// Copyright SQLRooms Contributors and contributors to the kepler.gl project

import React from 'react';
import {useCallback, useMemo, useState} from 'react';

import {Icons, LoadTileSetFactory} from '@kepler.gl/components';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  UseDisclosureReturnValue
} from '@sqlrooms/ui';
import {FileDropInput} from './FileDropInput';
import {getKeplerFactory} from './KeplerInjector';
import {KeplerProvider} from './KeplerProvider';
import {useIntl} from 'react-intl';

const DEFAULT_ACCEPTED_FORMATS = [
  'csv',
  'tsv',
  'parquet',
  'json',
  'geojson',
  'arrow',
  'shp',
  'kml'
];

const LoadTileSet = getKeplerFactory(LoadTileSetFactory);

export type LoadTileSet = (args: {
  tileset: {name: string; type: string; metadata: Record<string, any>};
  metadata?: Record<string, any>;
}) => void;

function LoadTileSetContent({
  loadTileSet,
  onClose
}: {
  loadTileSet: LoadTileSet;
  onClose?: () => void;
}) {
  const intl = useIntl();
  const onTilesetAdded = useCallback(
    (
      tileset: {name: string; type: string; metadata: Record<string, any>},
      metadata?: Record<string, any>
    ) => {
      loadTileSet({tileset, metadata});
      onClose?.();
    },
    [loadTileSet, onClose]
  );
  const meta = useMemo(() => ({}), []); // TODO: add metadata
  return (
    <LoadTileSet meta={meta} isAddingDatasets={false} intl={intl} onTilesetAdded={onTilesetAdded} />
  );
}

export enum AddDataMethods {
  Upload = 'upload',
  TileSet = 'tileset'
}
const ADD_DATA_METHODS = [
  {
    label: 'Local File',
    value: AddDataMethods.Upload
  },
  {
    label: 'Tiles',
    value: AddDataMethods.TileSet
  }
];

export type KeplerAddDataDialogProps = {
  addDataModal: Pick<UseDisclosureReturnValue, 'isOpen' | 'onClose'>;
  loadTileSet: LoadTileSet;
  loadFiles: (files: FileList | string[]) => Promise<void>;
  method?: AddDataMethods;
  acceptedFormats?: string[];
};

export const KeplerAddDataDialog = ({
  addDataModal,
  loadTileSet,
  loadFiles,
  method = AddDataMethods.Upload,
  acceptedFormats = DEFAULT_ACCEPTED_FORMATS
}: KeplerAddDataDialogProps) => {
  const [currentMethod, selectCurrentMethod] = useState<AddDataMethods>(method);
  const onFileDrop = useCallback(
    (files: FileList) => {
      loadFiles(files);
      addDataModal.onClose();
    },
    [loadFiles, addDataModal]
  );
  return (
    <KeplerProvider mapId={''}>
      <Dialog
        open={addDataModal.isOpen}
        onOpenChange={(isOpen: boolean) => !isOpen && addDataModal.onClose()}
      >
        <DialogContent className="h-[80vh] max-w-4xl min-w-md grid-rows-[auto_1fr]">
          <DialogHeader>
            <DialogTitle>Add Data</DialogTitle>
            <DialogDescription>Add data to the project.</DialogDescription>
          </DialogHeader>
          <Tabs
            defaultValue={currentMethod}
            className="flex h-full w-full flex-col gap-4 overflow-auto"
            onValueChange={value => selectCurrentMethod(value as AddDataMethods)}
          >
            <TabsList className="flex h-10 items-center justify-start gap-1">
              {ADD_DATA_METHODS.map(({value, label}) => (
                <TabsTrigger value={value} className="flex items-center gap-2" key={value}>
                  <span className="text-muted-foreground">{label}</span>
                </TabsTrigger>
              ))}
            </TabsList>

            {/** File Upload */}
            <TabsContent
              value={AddDataMethods.Upload}
              className="h-full w-full data-[state=inactive]:hidden"
            >
              <div className="h-min-[200px] flex h-full w-full items-center justify-center">
                <FileDropInput onFileDrop={onFileDrop}>
                  {acceptedFormats ? (
                    <div className="text-muted-foreground flex flex-wrap justify-center gap-2 opacity-80">
                      {acceptedFormats.map(ext => (
                        <Icons.FileType key={ext} ext={ext} height="50px" fontSize="9px" />
                      ))}
                    </div>
                  ) : null}
                </FileDropInput>
              </div>
            </TabsContent>

            {/** TileSet*/}
            <TabsContent
              value={AddDataMethods.TileSet}
              className="h-full w-full overflow-auto data-[state=inactive]:hidden"
            >
              <LoadTileSetContent loadTileSet={loadTileSet} onClose={addDataModal.onClose} />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </KeplerProvider>
  );
};

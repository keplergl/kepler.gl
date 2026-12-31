# Cloud Providers

The kepler.gl application does not have a backend, however it offers integration point for optional commercial backends. Each backend can integrate with kepler by adding a "cloud provider" object to kepler's global list of cloud providers.

These objects must implement certain minimal set of methods, and can optionally implement others, depending on the capability of the backend.

The set of methods available for cloud providers to implement is subject to change as new features are added to the front-end.


## Cloud Provider Object

A "cloud provider" object provides:
- a name and an icon
- any service specific methods (such as `uploadFile`)
- a set of oauth2 methods to plug into the authentication flow and get access tokens

Cloud-providers providers can implement the following properties

| Field/method | Description | Required? |
| --- | --- | --- |
| `name` | Name of the provider | required |
| `displayName` | Display name |
| `icon` | React Element to render as Icon |
| `thumbnail` | Size of the thumbnail image of the map that required by the provider |
| `hasPrivateStorage` | To participate in kepler's build-in private map saving function | required |
| `hasSharingUrl` | To participate in kepler's build-in share map via URL function | required |
| `getShareUrl` | To show user the shared Url of the map |
| `getMapUrl` | To update browser location once a map has been saved / loaded |
| `getAccessToken` | To participate in kepler's built-in oauth login routes |
| `getUserName` | To display user name of the logged in user |
| `login` | Method called to perform user login | required |
| `logout` | Method called to logout an user | required |
| `uploadMap` | Method called to upload map to storage | required |
| `isMapPublic` | To warn about access keys in the map before a save replaces a file that others can already open. Receives `{title, fileName}` and resolves to a boolean |
| `listMaps` | Method called to load a catalog of maps saved by the current user | required |
| `downloadMap` | Method called to download a specific map | required |
| `canPublishHtml` | To offer the provider when the destination of an HTML map export is "Publish" |
| `publishHtml` | Method called to publish an exported HTML map as a public web page | required if `canPublishHtml` returns `true` |


## Adding a new Cloud Provider

An instance of the provider is added to the array of cloud providers in
[`examples/demo-app/src/cloud-providers/index.js`](https://github.com/keplergl/kepler.gl/blob/master/examples/demo-app/src/cloud-providers/index.js)
then passed to the kepler.gl demo app.

Example providers:
- [Dropbox](https://github.com/keplergl/kepler.gl/blob/master/examples/demo-app/src/cloud-providers/dropbox/dropbox-provider.js)
- [Google Drive](https://github.com/keplergl/kepler.gl/blob/master/examples/demo-app/src/cloud-providers/google-drive/google-drive-provider.js)
- [Hugging Face](https://github.com/keplergl/kepler.gl/blob/master/examples/demo-app/src/cloud-providers/hugging-face/hugging-face-provider.js) (only publishes HTML maps)

```js
import {Provider} from '@kepler.gl/cloud-providers';

class MyProvider extends Provider {
    constructor() {
        this.name = 'foo';
        this.displayName = 'My Provider';
    }

    // ... other required methods below
}

const myProvider = new MyProvider();
const App = () =>
    <KeplerGl
        mapboxApiAccessToken={CLOUD_PROVIDERS_CONFIGURATION.MAPBOX_TOKEN}
        id="map"
        cloudProviders={[myProvider]}
    />
```


## Cloud Provider Instance Fields and Methods

See [Cloud Provider API](./cloud-provider.md)

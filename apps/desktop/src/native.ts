import { Shelf as native, type ShelfModule } from 'skillshelf-native'

// A native-window test can substitute this port before the app loads any preferences.
export const Shelf: ShelfModule & { sample?: boolean } = {
  read: (key) => native.read(key),
  save: (key, json) => native.save(key, json),
  folder: (title) => native.folder(title),
  canonical: (path) => native.canonical(path),
  reveal: (path) => native.reveal(path),
  request: (method, params) => native.request(method, params),
}

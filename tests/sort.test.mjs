import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SORT, readSort, sortStorageKey, sortEntries, fileType } from "../src/lib/sort.ts";
const entry = (name, size, modified_ms, extension, is_dir = false) => ({
  name, path: "/" + name, size, modified_ms, extension, is_dir, is_hidden: false, is_symlink: false,
});
const items = [entry("file10.txt", 30, 200, "txt"), entry("file2.txt", 10, 100, "txt"),
  entry("photo.png", 20, 300, "png"), entry("Folder", 0, 400, "", true), entry("old", 0, 0, "")];
const names = (opts) => sortEntries(items, { ...DEFAULT_SORT, ...opts }).map(x => x.name);
test("natural names and folders first in both directions", () => {
  assert.deepEqual(names({}), ["Folder", "file2.txt", "file10.txt", "old", "photo.png"]);
  assert.deepEqual(names({ ascending: false }), ["Folder", "photo.png", "old", "file10.txt", "file2.txt"]);
});
test("size ascending and descending; directory size not recursively computed", () => {
  assert.deepEqual(names({key:"size"}), ["Folder","old","file2.txt","photo.png","file10.txt"]);
  assert.deepEqual(names({key:"size",ascending:false,foldersFirst:false}), ["file10.txt","photo.png","file2.txt","old","Folder"]);
});
test("modified date, missing metadata last, folder grouping optional", () => {
  assert.deepEqual(names({key:"modified",ascending:false,foldersFirst:false}), ["Folder","photo.png","file10.txt","file2.txt","old"]);
  assert.deepEqual(names({key:"modified",foldersFirst:false}), ["file2.txt","file10.txt","photo.png","Folder","old"]);
});
test("file type, case-insensitive extension and deterministic natural-name tie break", () => {
  assert.deepEqual(names({key:"type",foldersFirst:false}), ["old","Folder","photo.png","file2.txt","file10.txt"]);
  assert.deepEqual(names({key:"type",ascending:false}), ["Folder","file2.txt","file10.txt","photo.png","old"]);
  assert.equal(fileType(entry("photo.PNG", 1, 1, "PNG")), "PNG");
});
test("left/right independently saved, validated preferences and non-mutating sort", () => {
  const storage = new Map();
  const left = {...DEFAULT_SORT,key:"modified",ascending:false};
  const right = {...DEFAULT_SORT,key:"size",foldersFirst:false};
  storage.set(sortStorageKey("left"),JSON.stringify(left));
  storage.set(sortStorageKey("right"),JSON.stringify(right));
  assert.deepEqual(readSort(storage.get(sortStorageKey("left"))),left);
  assert.deepEqual(readSort(storage.get(sortStorageKey("right"))),right);
  assert.deepEqual(readSort("bad"),DEFAULT_SORT);
  assert.deepEqual(readSort(JSON.stringify({...left,key:"unsupported"})),DEFAULT_SORT);
  const snapshot = items.slice();
  sortEntries(items,left); sortEntries(items,right);
  assert.deepEqual(items,snapshot);
});

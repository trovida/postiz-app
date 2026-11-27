// file-type is ESM-only, which jest (CommonJS) can't load. Specs that reach it
// only through the import graph (upload storage) never call it; a spec that
// needs real detection must mock it explicitly.
const unavailable = () => {
  throw new Error('file-type is not available under jest; mock it in the spec');
};
module.exports = { fileTypeFromBuffer: unavailable, fileTypeFromFile: unavailable, fileTypeFromStream: unavailable };

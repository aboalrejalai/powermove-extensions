# Sharing an extension

## Give it to someone

Zip the folder itself, so that it unpacks to one folder named after the id. They unzip it, open the Extensions window in Powermove, choose **Made by You** and drop the folder in. Powermove refuses a folder whose extension is already there: to update, they remove the old one first.

Leave out `.DS_Store`, `node_modules` and anything private. Read the source once more for keys, your own name in paths (`/Users/…`) and test files.

## The README

A person decides from it whether to trust code with full access to their editor. In this order: what it does in a sentence, a picture, how to use it, what it needs, which programs it runs and which addresses it contacts, and the Powermove version it was made for.

## Versions

Start at `0.0.1` and raise it with every update people receive. The number is in `manifest.json`; the notes are in `CHANGELOG.md` under `## 0.0.2`, in words a user understands.

## A repository of extensions

This repository is laid out for it: one folder per extension, and a tag such as `clip-notes-v0.0.2` starts a GitHub action that checks the folder, zips it and makes a release. To add one here, put its folder at the top level with a manifest, README and changelog, then run:

```bash
node scripts/pack.mjs clip-notes
```

## The Store

Powermove has its own Store. Publishing there is public and in the person's name, so do it only when they ask for exactly that. Store extensions run confined. An extension that needs `full-access` asks each person to trust it first.

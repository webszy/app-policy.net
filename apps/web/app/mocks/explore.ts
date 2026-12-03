import type { ExploreAppSummary } from '~/types/explore'

// Original fictional fixtures. Field names for store metadata and document kinds
// follow the collector's legal contract. None of these records come from its data directory.
interface Sample {
  slug: string
  app_name: string
  developer_name: string
  primary_category?: string
  bundle_id?: string
  storefronts: string[]
  platforms: string[]
  icon: NonNullable<ExploreAppSummary['icon']>
  documents: ('privacy_policy' | 'terms_of_service')[]
  activity: string
  item: string
  checked?: string
}

export const samples: Sample[] = [
  {
    slug: 'fold-atlas', app_name: 'Fold Atlas', developer_name: 'Northfold Studio', primary_category: 'Travel',
    bundle_id: 'example.foldatlas', storefronts: ['us', 'cn'], platforms: ['iOS', 'Android'], icon: 'fold',
    documents: ['privacy_policy', 'terms_of_service'], activity: 'plan walking routes', item: 'route notes', checked: '2026-12-03',
  },
  {
    slug: 'meter-finch', app_name: 'Meter Finch', developer_name: 'Needle & Dial', primary_category: 'Music',
    storefronts: ['us'], platforms: ['iOS'], icon: 'meter',
    documents: ['privacy_policy'], activity: 'practice a rhythm', item: 'practice logs',
  },
  {
    slug: 'margin-grove', app_name: 'Margin Grove', developer_name: 'Underleaf Works', primary_category: 'Productivity',
    bundle_id: 'example.margingrove', storefronts: ['cn'], platforms: ['macOS', 'iOS'], icon: 'leaf',
    documents: ['privacy_policy', 'terms_of_service'], activity: 'annotate a reading list', item: 'book notes',
  },
  {
    slug: 'orbit-spool', app_name: 'Orbit Spool', developer_name: 'Small Hours Lab', primary_category: 'Productivity',
    storefronts: ['us'], platforms: ['Android'], icon: 'orbit',
    documents: ['terms_of_service'], activity: 'organize focus sessions', item: 'session plans',
  },
  {
    slug: 'trellis-type', app_name: 'Trellis Type', developer_name: 'Linestep Studio', primary_category: 'Design',
    storefronts: ['cn'], platforms: ['macOS'], icon: 'grid',
    documents: ['privacy_policy', 'terms_of_service'], activity: 'arrange type specimens', item: 'lettering sheets',
  },
  {
    slug: 'tide-thimble', app_name: 'Tide Thimble', developer_name: 'Pebble Register', primary_category: 'Travel',
    storefronts: ['us'], platforms: ['Android', 'iOS'], icon: 'wave',
    documents: ['privacy_policy'], activity: 'keep a coastal journal', item: 'shoreline entries',
  },
  {
    slug: 'kiln-pocket', app_name: 'Kiln Pocket', developer_name: 'Clay Mile',
    storefronts: [], platforms: ['iOS'], icon: 'arch',
    documents: ['privacy_policy'], activity: 'record pottery experiments', item: 'firing notes',
  },
  {
    slug: 'reed-ledger', app_name: 'Reed Ledger', developer_name: 'Pale Ruler Studio', primary_category: 'Education',
    storefronts: ['cn'], platforms: ['iOS', 'macOS'], icon: 'stack',
    documents: ['privacy_policy', 'terms_of_service'], activity: 'organize field observations', item: 'field notes',
  },
]

export function samplePrivacy(app: Sample) {
  return `## Overview

${app.app_name} is a fictional app for people who ${app.activity}. This example describes how a private notebook could handle the ${app.item} you add.

## Information in your notebook

You choose which entries to save. A new notebook starts empty.

| Information | Purpose |
| --- | --- |
| ${app.item[0]!.toUpperCase() + app.item.slice(1)} | Reopen an entry you saved |
| Display preferences | Restore the reading size you chose |

## Storage and sharing

In this example, the notebook lives on your device. To share an entry, you choose a file and its destination.

> An exported copy can outlive the entry in your notebook.

### Your choices

- Edit an entry from your notebook.
- Export a copy before removing it.
- Delete an entry you no longer need.

## Removing an entry

Open the entry, choose Remove, and confirm your choice. To review the information each entry can contain, see [Information in your notebook](#section-information-in-your-notebook).`
}

export function sampleTerms(app: Sample) {
  return `## Using the app

This fictional agreement illustrates the terms for using ${app.app_name} to ${app.activity}. It applies to the sample workspace described here.

## Your work

You choose what to include in your ${app.item}. Keep a separate copy of anything you want to use outside the workspace.

### Working with others

1. Check which entries are in your export.
2. Ask before including someone else's work.
3. Choose who receives the file.

> Sharing a copy gives the recipient access to the material inside it.

## Ending use

You can export your work and remove the sample workspace from your device. The [Your work](#section-your-work) section describes the copies you can keep.`
}

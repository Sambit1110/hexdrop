import type { ComponentType } from 'react'
import type { ToolProps } from '@/app/types'
import type { ActionId } from '@/domain/actions'
import { CompressImageTool, ConvertImageTool, CropImageTool, ResizeImageTool } from './imageTools'
import { ExtractTextTool, HideDetailsTool, SignPdfTool } from './docTools'
import { ScanTool } from './scanTool'
import { PhotoSheetTool } from './sheetTool'
import { AudioToMp3Tool, CompressVideoTool, ExtractAudioTool, VideoToMp4Tool } from './mediaTools'
import { CompressPdfTool, PdfToImagesTool } from './pdfCompress'
import { DeleteTool, ImagesToPdfTool, MergeTool, RotateTool, SplitTool } from './pdfTools'

export const TOOLS: Partial<Record<ActionId, ComponentType<ToolProps>>> = {
  'pdf-compress': CompressPdfTool,
  'pdf-merge': MergeTool,
  'pdf-split': SplitTool,
  'pdf-delete': DeleteTool,
  'pdf-rotate': RotateTool,
  'pdf-to-images': PdfToImagesTool,
  'images-to-pdf': ImagesToPdfTool,
  'img-compress': CompressImageTool,
  'img-resize': ResizeImageTool,
  'img-crop': CropImageTool,
  'img-convert': ConvertImageTool,
  'hide-details': HideDetailsTool,
  'extract-text': ExtractTextTool,
  'sign-pdf': SignPdfTool,
  scan: ScanTool,
  'photo-sheet': PhotoSheetTool,
  'video-compress': CompressVideoTool,
  'video-mp4': VideoToMp4Tool,
  'extract-audio': ExtractAudioTool,
  'audio-mp3': AudioToMp3Tool,
}

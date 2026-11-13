declare module 'mammoth' {
  export interface ConvertResult {
    value: string;
    messages: Array<{
      type: string;
      message: string;
    }>;
  }

  export interface ImageConverter {
    __mammothBrand?: 'ImageConverter';
  }

  export interface ConvertOptions {
    styleMap?: string | string[];
    includeEmbeddedStyleMap?: boolean;
    includeDefaultStyleMap?: boolean;
    convertImage?: ImageConverter;
    ignoreEmptyParagraphs?: boolean;
  }

  export interface MammothInput {
    arrayBuffer?: ArrayBuffer;
    buffer?: Buffer;
    path?: string;
  }

  export const images: {
    dataUri: ImageConverter;
    imgElement: (
      fn: (image: unknown) => Promise<{ src: string; alt?: string }>,
    ) => ImageConverter;
  };

  export function convertToMarkdown(
    input: MammothInput,
    options?: ConvertOptions,
  ): Promise<ConvertResult>;

  export function convertToHtml(
    input: MammothInput,
    options?: ConvertOptions,
  ): Promise<ConvertResult>;

  export function extractRawText(input: MammothInput): Promise<ConvertResult>;
}

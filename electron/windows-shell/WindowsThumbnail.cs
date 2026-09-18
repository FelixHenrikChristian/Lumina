using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

namespace Lumina.WindowsShell
{
    [StructLayout(LayoutKind.Sequential)]
    public struct ThumbnailSize
    {
        public int Width;
        public int Height;

        public ThumbnailSize(int width, int height)
        {
            Width = width;
            Height = height;
        }
    }

    /// <summary>
    /// IShellItemImageFactory: the same source File Explorer uses for its
    /// thumbnails (image codecs, video frames, EXIF orientation, and the
    /// system thumbnail cache all come for free).
    /// </summary>
    [ComImport]
    [Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItemImageFactory
    {
        [PreserveSig]
        int GetImage(ThumbnailSize size, int flags, out IntPtr bitmap);
    }

    public static class ThumbnailRunner
    {
        private const int SIIGBF_RESIZETOFIT = 0x00;
        private const int SIIGBF_THUMBNAILONLY = 0x08;

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        private static extern void SHCreateItemFromParsingName(
            string path,
            IntPtr bindContext,
            ref Guid riid,
            [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory factory);

        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DeleteObject(IntPtr handle);

        /// <summary>
        /// Writes a JPEG thumbnail of <paramref name="source"/> to
        /// <paramref name="output"/>, at most width x height pixels. Throws
        /// when the Shell has no thumbnail for the file (icons are never
        /// substituted: the caller shows its own glyph instead).
        /// </summary>
        public static int[] Generate(string source, string output, int width, int height, long quality)
        {
            Guid iid = typeof(IShellItemImageFactory).GUID;
            IShellItemImageFactory factory;
            SHCreateItemFromParsingName(source, IntPtr.Zero, ref iid, out factory);

            IntPtr bitmapHandle;
            int hr = factory.GetImage(new ThumbnailSize(width, height), SIIGBF_RESIZETOFIT | SIIGBF_THUMBNAILONLY, out bitmapHandle);
            if (hr != 0)
            {
                Marshal.ThrowExceptionForHR(hr);
            }
            if (bitmapHandle == IntPtr.Zero)
            {
                throw new InvalidOperationException("The Shell returned no thumbnail.");
            }

            try
            {
                using (Bitmap bitmap = Image.FromHbitmap(bitmapHandle))
                {
                    string temp = output + ".tmp-" + Guid.NewGuid().ToString("N");
                    try
                    {
                        SaveJpeg(bitmap, temp, quality);
                        if (File.Exists(output))
                        {
                            File.Delete(output);
                        }
                        File.Move(temp, output);
                    }
                    finally
                    {
                        if (File.Exists(temp))
                        {
                            File.Delete(temp);
                        }
                    }
                    return new int[] { bitmap.Width, bitmap.Height };
                }
            }
            finally
            {
                DeleteObject(bitmapHandle);
            }
        }

        private static void SaveJpeg(Bitmap bitmap, string path, long quality)
        {
            ImageCodecInfo encoder = null;
            foreach (ImageCodecInfo codec in ImageCodecInfo.GetImageEncoders())
            {
                if (codec.FormatID == ImageFormat.Jpeg.Guid)
                {
                    encoder = codec;
                    break;
                }
            }
            if (encoder == null)
            {
                throw new InvalidOperationException("No JPEG encoder is available.");
            }
            using (EncoderParameters parameters = new EncoderParameters(1))
            {
                parameters.Param[0] = new EncoderParameter(Encoder.Quality, quality);
                bitmap.Save(path, encoder, parameters);
            }
        }
    }
}

import { useEffect, useRef, useState } from 'react'

const MAX_IMAGE_BYTES = 10 * 1024 * 1024

type PaymentProofPickerProps = {
  file?: File
  onChange: (file: File | undefined) => void
  onError: (message: string | null) => void
}

export function PaymentProofPicker({ file, onChange, onError }: PaymentProofPickerProps) {
  const cameraInput = useRef<HTMLInputElement>(null)
  const galleryInput = useRef<HTMLInputElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const cameraStream = useRef<MediaStream | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  useEffect(() => {
    if (cameraOpen && video.current && cameraStream.current) {
      video.current.srcObject = cameraStream.current
      void video.current.play()
    }
  }, [cameraOpen])

  useEffect(() => () => cameraStream.current?.getTracks().forEach((track) => track.stop()), [])

  async function selectFile(selected?: File) {
    if (!selected) return
    const isHeic = /\.(heic|heif)$/i.test(selected.name) || /image\/(heic|heif)/i.test(selected.type)
    if (!selected.type.startsWith('image/') && !isHeic) {
      onChange(undefined)
      onError('Please select an image.')
      return
    }
    if (selected.size > MAX_IMAGE_BYTES) {
      onChange(undefined)
      onError('Image is too large. Choose an image smaller than 10 MB.')
      return
    }
    onError(null)
    if (!isHeic) return onChange(selected)
    setProcessing(true)
    try {
      const { default: heic2any } = await import('heic2any')
      const converted = await heic2any({ blob: selected, toType: 'image/jpeg', quality: 0.9 })
      const jpeg = Array.isArray(converted) ? converted[0] : converted
      const baseName = selected.name.replace(/\.(heic|heif)$/i, '') || 'payment-proof'
      onChange(new File([jpeg], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() }))
    } catch {
      onChange(undefined)
      onError('This HEIC photo could not be prepared. Change the camera format to Most Compatible or choose a JPEG image.')
    } finally {
      setProcessing(false)
    }
  }

  function clearFile() {
    onChange(undefined)
    onError(null)
    if (cameraInput.current) cameraInput.current.value = ''
    if (galleryInput.current) galleryInput.current.value = ''
  }

  function stopCamera() {
    cameraStream.current?.getTracks().forEach((track) => track.stop())
    cameraStream.current = null
    setCameraOpen(false)
  }

  async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return cameraInput.current?.click()
    setProcessing(true)
    onError(null)
    try {
      cameraStream.current = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } })
      setCameraOpen(true)
    } catch {
      onError('Camera access was unavailable. Use the gallery or allow camera permission and try again.')
    } finally {
      setProcessing(false)
    }
  }

  async function capturePhoto() {
    const source = video.current
    if (!source || !source.videoWidth || !source.videoHeight) return onError('The camera is still starting. Try again in a moment.')
    const maxWidth = 1600
    const scale = Math.min(1, maxWidth / source.videoWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(source.videoWidth * scale)
    canvas.height = Math.round(source.videoHeight * scale)
    canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
    if (!blob) return onError('The camera photo could not be prepared. Please try again.')
    stopCamera()
    await selectFile(new File([blob], `payment-proof-${Date.now()}.jpg`, { type: 'image/jpeg' }))
  }

  function openGallery() {
    if (galleryInput.current) {
      galleryInput.current.value = ''
      galleryInput.current.click()
    }
  }

  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm" aria-labelledby="payment-proof-title">
      <h2 id="payment-proof-title" className="text-sm font-bold tracking-wide">PAYMENT VERIFICATION <span className="text-redbooth-600" aria-hidden="true">*</span><span className="sr-only">required</span></h2>

      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Take payment verification photo with rear camera"
        className="sr-only"
        onChange={(event) => void selectFile(event.target.files?.[0])}
      />
      <input
        ref={galleryInput}
        type="file"
        accept="image/*"
        aria-label="Choose payment verification photo from gallery"
        className="sr-only"
        onChange={(event) => void selectFile(event.target.files?.[0])}
      />

      {processing ? <div className="mt-4 rounded-2xl border bg-gray-50 p-8 text-center text-sm font-semibold text-gray-600">Preparing camera...</div> : previewUrl ? (
        <div className="mt-4">
          <div className="overflow-hidden rounded-2xl border bg-gray-100">
            <img src={previewUrl} alt="Selected payment verification preview" className="h-56 w-full object-contain" />
          </div>
          <p className="mt-3 text-sm font-semibold text-green-700">✓ Verification photo ready</p>
          <p className="mt-1 truncate text-xs text-gray-500">{file?.name}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => void openCamera()} className="min-h-12 rounded-xl border border-redbooth-200 bg-redbooth-50 px-3 text-sm font-bold text-redbooth-700">Retake Photo</button>
            <button type="button" onClick={openGallery} className="min-h-12 rounded-xl border bg-white px-3 text-sm font-bold text-gray-700">Change Photo</button>
          </div>
          <button type="button" onClick={clearFile} className="mt-2 min-h-11 w-full text-sm font-semibold text-gray-500">Remove photo</button>
        </div>
      ) : (
        <div className="mt-4">
          <button type="button" onClick={() => void openCamera()} className="flex min-h-20 w-full items-center justify-center rounded-2xl border-2 border-redbooth-200 bg-redbooth-50 px-5 text-base font-bold text-redbooth-700">
            <span className="mr-2 text-xl" aria-hidden="true">📷</span> TAKE PHOTO
          </button>
          <button type="button" onClick={openGallery} className="mt-3 min-h-12 w-full rounded-xl border bg-white px-4 text-sm font-bold text-gray-700">CHOOSE FROM GALLERY</button>
          <p className="mt-3 text-center text-xs text-gray-500">Image required · Maximum 10 MB</p>
        </div>
      )}
      {cameraOpen && <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Payment proof camera"><div className="flex items-center justify-between p-4 text-white"><p className="font-bold">Take verification photo</p><button type="button" onClick={stopCamera} className="min-h-11 rounded-xl border border-white/40 px-4 font-semibold">Cancel</button></div><video ref={video} playsInline muted className="min-h-0 flex-1 object-contain"/><div className="p-5"><button type="button" onClick={() => void capturePhoto()} className="min-h-14 w-full rounded-2xl bg-white text-lg font-bold text-gray-950">CAPTURE PHOTO</button></div></div>}
    </section>
  )
}

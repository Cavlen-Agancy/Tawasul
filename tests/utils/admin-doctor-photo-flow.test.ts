import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const pageSource = readFileSync('pages/admin/doctors/index.vue', 'utf8')
const composableSource = readFileSync('modules/admin/composables/useAdminDashboard.ts', 'utf8')

describe('admin doctor create photo wiring', () => {
  it('exposes uploadDoctorPhoto from the dashboard composable', () => {
    expect(composableSource).toMatch(/function uploadDoctorPhoto\(/)
    expect(composableSource).toMatch(/\buploadDoctorPhoto,\s*\n?\s*uploadDoctorPhotoWithProgress,/)
  })

  it('destructures and calls uploadDoctorPhoto after doctor creation', () => {
    // Regression guard: the create page previously called an undefined
    // identifier, so the photo request was never sent and the doctor was
    // created with no photo URL.
    expect(pageSource).toMatch(/createDoctor,[\s\S]{0,200}uploadDoctorPhoto\s*\}\s*=\s*useAdminDashboard\(\)/)
    expect(pageSource).toMatch(/await uploadDoctorPhoto\(createdId, addPhoto\.value\)/)
  })

  it('refreshes the admin list after a successful photo upload', () => {
    expect(pageSource).toMatch(/await uploadDoctorPhoto\(createdId, addPhoto\.value\)[\s\S]{0,200}await fetchDoctors\(\)/)
  })
})

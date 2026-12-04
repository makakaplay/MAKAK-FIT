import { BoxGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three'
import { v } from './poses'

const sphere = new SphereGeometry(1, 24, 16)
const box = new BoxGeometry(1, 1, 1)
const shaft = new CylinderGeometry(1, 1, 1, 16)
const vertical = v(0, 1, 0)
export function material(color: number, roughness = .68, metalness = 0) {
  return new MeshStandardMaterial({ color, roughness, metalness })
}
export function oval(group: Group, skin: MeshStandardMaterial, scale: Vector3, position = v()) {
  const mesh = new Mesh(sphere, skin)
  mesh.scale.copy(scale)
  mesh.position.copy(position)
  group.add(mesh)
  return mesh
}
export function block(group: Group, skin: MeshStandardMaterial, scale: Vector3, position = v(), angle = 0) {
  const mesh = new Mesh(box, skin)
  mesh.scale.copy(scale)
  mesh.position.copy(position)
  mesh.rotation.x = angle
  group.add(mesh)
  return mesh
}
export function rod(group: Group, skin: MeshStandardMaterial, a: Vector3, b: Vector3, radius: number) {
  const mesh = new Mesh(shaft, skin)
  group.add(mesh)
  alignRod(mesh, a, b, radius)
  return mesh
}
export function alignRod(mesh: Mesh, a: Vector3, b: Vector3, radius: number) {
  const direction = b.clone().sub(a)
  const length = Math.max(.001, direction.length())
  mesh.position.copy(a).lerp(b,.5)
  mesh.scale.set(radius,length,radius)
  mesh.quaternion.setFromUnitVectors(vertical,direction.normalize())
}
export function alignOval(mesh: Mesh, a: Vector3, b: Vector3, width: number, depth: number, cover=.09) {
  const direction = b.clone().sub(a)
  const length = Math.max(.001, direction.length())
  mesh.position.copy(a).lerp(b,.42)
  mesh.scale.set(width,length*.55+cover,depth)
  mesh.quaternion.setFromUnitVectors(vertical,direction.normalize())
}
export function orientation(group: Group, lateral: Vector3, spine: Vector3) {
  const forward = lateral.clone().cross(spine).normalize()
  const across = spine.clone().cross(forward).normalize()
  group.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(across,spine,forward))
}
